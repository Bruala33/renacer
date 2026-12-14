/**
 * PIANO COMMUNITY — EVOLUCIÓN DESCUBRIR (HOME)
 * Estética Retro-Analógica de Lujo: Chopin & Co 1928 / Steinway & Sons Las Vegas 1977
 *
 * Incluye los 7 Módulos Integrados:
 *  - Módulo 1: Navegación Home = Descubrir + Buscador + Conservación Total
 *  - Módulo 2: "Crate Digger" — Swipe Deck Táctil & Vista Compacta (Vinilo 1928 + Casete 1977)
 *  - Módulo 3: Motor de Audio "Dual-Stream" (Preview <100ms + Fade-in 300ms + Precarga HD + Crossfade + Buffer Reuse)
 *  - Módulo 4: Algoritmo Híbrido Real "Analog DNA Engine" (ExternalMusicGraphService + Vector 8D + Similitud de Coseno + UCB1 + 4 Diales de Válvulas + Session Bloom Filter 100)
 *  - Módulo 5: Reproductor Completo Estilo Spotify (Mini-Player Persistente + Tocadiscos Pantalla Completa con Aguja Interactiva + MediaSession Lock Screen)
 *  - Módulo 6: Feed Inferior Tipo Spotify (Mi Mix Diario + Carruseles Inteligentes + Colecciones de YouTube con 🎧 Reproducir Playlist y 🎹 Jugar)
 *  - Módulo 7: Rendimiento, Persistencia (localStorage + IndexedDB + Servidor) y Fade-out 200ms al Jugar
 */

(function () {
  'use strict';

  const STORAGE_KEY_DNA = 'piano_user_music_dna_v1';
  const STORAGE_KEY_GRAPH_CACHE = 'piano_music_graph_cache_v1';
  const STORAGE_KEY_PLAYER_STATE = 'piano_continuous_player_state_v1';
  const THREE_MONTHS_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000;

  const _NORM_TITLE_CACHE = new Map();
  const _NORM_ARTIST_CACHE = new Map();

  function normalizeSongPart(str, isArtist = false) {
    const raw = String(str || '');
    if (!raw) return '';
    const cache = isArtist ? _NORM_ARTIST_CACHE : _NORM_TITLE_CACHE;
    const hit = cache.get(raw);
    if (hit !== undefined) return hit;

    let s = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    s = s
      .replace(/\(.*?\)|\[.*?\]|\{.*?\}/g, ' ')
      .replace(/\b(official|oficial|music|video|videoclip|audio|lyric|lyrics|letra|remastered|remaster|remasterizado|live|en vivo|directo|version|edit|radio edit|extended|mix|hd|4k|hq|topic|vevo|visualizer|acustico|acoustic|session|sessions|ost|soundtrack)\b/gi, ' ')
      .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
      .replace(/\b(feat\.?|ft\.?|con|with|prod\.?)\b.*$/i, ' ');
    if (isArtist) {
      const firstPart = s.split(/\s*(?:,|&|\/|;| x | and | y | vs\.? )\s*/i)[0];
      if (firstPart && firstPart.trim().length >= 2) s = firstPart;
    } else if (s.includes(' - ')) {
      const parts = s.split(' - ').map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) s = parts[parts.length - 1];
    }
    const res = s.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cache.size > 6000) cache.clear();
    cache.set(raw, res);
    return res;
  }

  function repairSpanishBrokenAccents(str) {
    if (typeof window.repairSpanishBrokenAccents === 'function') {
      return window.repairSpanishBrokenAccents(str);
    }
    if (!str) return '';
    return String(str)
      .replace(/José[eéÉ]+/g, 'José')
      .replace(/Bosé[eéÉ]+/g, 'Bosé')
      .replace(/café[eéÉ]+/gi, 'café')
      .replace(/\bDON\s+José/gi, 'Don José');
  }

  function getCanonicalSongSignature(title, artist, trackObj = null) {
    if (trackObj && typeof trackObj === 'object' && trackObj._canonSig !== undefined) {
      return trackObj._canonSig;
    }
    let cleanTitle = normalizeSongPart(title, false);
    const cleanArtist = normalizeSongPart(artist, true);
    if (cleanArtist && cleanTitle.startsWith(cleanArtist + ' ')) {
      cleanTitle = cleanTitle.slice(cleanArtist.length).trim();
    }
    const sig = cleanTitle ? `${cleanTitle}__${cleanArtist || 'any'}` : '';
    if (trackObj && typeof trackObj === 'object') {
      trackObj._normTitle = cleanTitle;
      trackObj._normArtist = cleanArtist;
      trackObj._canonSig = sig;
    }
    return sig;
  }

  function areSameCanonicalSong(trackA, trackB) {
    if (!trackA || !trackB) return false;
    if (trackA === trackB) return true;
    const idA = String(trackA.id || '').trim();
    const idB = String(trackB.id || '').trim();
    if (idA && idB && idA === idB) return true;
    const vidA = String(trackA.videoId || '').trim();
    const vidB = String(trackB.videoId || '').trim();
    if (vidA && vidB && vidA === vidB) return true;

    const sigA = getCanonicalSongSignature(trackA.title, trackA.artist, trackA);
    const sigB = getCanonicalSongSignature(trackB.title, trackB.artist, trackB);
    if (sigA && sigB && sigA === sigB) return true;

    const tA = trackA._normTitle !== undefined ? trackA._normTitle : normalizeSongPart(trackA.title, false);
    const tB = trackB._normTitle !== undefined ? trackB._normTitle : normalizeSongPart(trackB.title, false);
    if (!tA || !tB) return false;

    const aA = trackA._normArtist !== undefined ? trackA._normArtist : normalizeSongPart(trackA.artist, true);
    const aB = trackB._normArtist !== undefined ? trackB._normArtist : normalizeSongPart(trackB.artist, true);
    const artistMatch = (!aA || !aB || aA === 'youtube' || aB === 'youtube' || aA === 'artista' || aB === 'artista')
      ? true
      : (aA === aB || aA.includes(aB) || aB.includes(aA));

    if (!artistMatch) return false;
    if (tA === tB) return true;
    if (tA.length >= 5 && tB.length >= 5 && (tA.includes(tB) || tB.includes(tA))) {
      return true;
    }
    return false;
  }

  const CANONICAL_YT_VIDEO_OWNERS = {
    v2AC41dglnM: 'back in black',
    fJ9rUzIMcZQ: 'bohemian rhapsody',
    'CD-E-LDc384': 'enter sandman',
    hTWKbfoikeg: 'smells like teen spirit',
    eVTXPUF4Oz4: 'in the end',
    CSvFpBOe8eY: 'chop suey',
    '3YxaaGgTQYM': 'bring me to life',
    'Soa3gO7tL-c': 'boulevard of broken dreams',
    YlUKcNNmywk: 'californication',
    '6fVE8kSM43I': 'duality',
    DelhLppPSxY: 'hail to the king',
    SBjQ9tuuTJQ: 'the pretender',
    kXYiU_JCYtU: 'numb',
    'TUVcZfQe-Kw': 'levitating',
    '4NRXx6U8ABQ': 'blinding lights',
    '09R8_2nJtjg': 'sugar',
    'CwkzK-F0Y00': 'gurenge',
    'wDGhu8-4N-4': 'megalovania',
    QHRuTYtSbJQ: 'bfg division',
    UOxkGD8qRB4: 'pop stars',
    '1tk1pqwrOys': 'kaikai kitan',
    'CID-sYQNCew': 'guren no yumiya',
    aBkTkxKDduc: 'sweden'
  };

  let _curatedCanonicalCache = null;
  let _curatedCanonicalKeyCount = 0;

  function resolveCuratedTrackMeta(rawVid, title, artist) {
    const vid = String(rawVid || '').replace(/^magic_yt_|^yt_/, '').trim();
    const db = (typeof window !== 'undefined' && window.CURATED_PLAYLIST_DATABASE) ||
               (typeof CURATED_PLAYLIST_DATABASE !== 'undefined' ? CURATED_PLAYLIST_DATABASE : null);
    if (db && (!_curatedCanonicalCache || Object.keys(db).length !== _curatedCanonicalKeyCount)) {
      _curatedCanonicalCache = new Map();
      _curatedCanonicalKeyCount = Object.keys(db).length;
      for (const plData of Object.values(db)) {
        for (const tr of (plData?.tracks || [])) {
          if (!tr || !tr.id) continue;
          if (!_curatedCanonicalCache.has(tr.id)) {
            _curatedCanonicalCache.set(tr.id, {
              normTitle: normalizeSongPart(tr.title, false),
              normArtist: normalizeSongPart(tr.artist, true)
            });
          }
        }
      }
    }

    const normTitle = normalizeSongPart(title, false);
    const normArtist = normalizeSongPart(artist, true);
    const slug = `${normArtist || 'art'}_${normTitle || 'song'}`.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 64) || 'track';

    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) {
      return {
        id: `magic_cand_${slug}`,
        videoId: '',
        thumbnail: './app_logo.png',
        isPlaceholder: !vid ? false : true
      };
    }

    const ownerFromDb = _curatedCanonicalCache ? _curatedCanonicalCache.get(vid) : null;
    const ownerHint = ownerFromDb?.normTitle || CANONICAL_YT_VIDEO_OWNERS[vid] || '';
    let isPlaceholder = false;
    if (ownerHint && normTitle) {
      const hintNorm = normalizeSongPart(ownerHint, false);
      if (hintNorm && !normTitle.includes(hintNorm) && !hintNorm.includes(normTitle)) {
        isPlaceholder = true;
      }
    }

    if (isPlaceholder) {
      return {
        id: `magic_cand_${slug}`,
        videoId: '',
        thumbnail: './app_logo.png',
        isPlaceholder: true
      };
    }
    return {
      id: `magic_yt_${vid}`,
      videoId: vid,
      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      isPlaceholder: false
    };
  }
  if (typeof window !== 'undefined') {
    window.resolveCuratedTrackMeta = resolveCuratedTrackMeta;
  }

  function buildTrackListLookupIndex(list) {
    if (!Array.isArray(list)) {
      return { ids: new Set(), vids: new Set(), sigs: new Set(), titles: new Set(), artists: new Set() };
    }
    const firstId = list.length > 0 ? String(list[0]?.id || '') : '';
    const lastId = list.length > 0 ? String(list[list.length - 1]?.id || '') : '';
    const cacheStamp = `${list.length}:${firstId}:${lastId}`;
    if (list._fastLookupIndex && list._fastLookupStamp === cacheStamp) {
      return list._fastLookupIndex;
    }
    const ids = new Set();
    const vids = new Set();
    const sigs = new Set();
    const titles = new Set();
    const artists = new Set();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;
      const id = String(item.id || '').trim();
      if (id) ids.add(id);
      const vid = String(item.videoId || '').trim();
      if (vid) vids.add(vid);
      const sig = getCanonicalSongSignature(item.title, item.artist, item);
      if (sig) sigs.add(sig);
      const nt = item._normTitle || normalizeSongPart(item.title, false);
      if (nt) titles.add(nt);
      const na = item._normArtist || normalizeSongPart(item.artist, true);
      if (na && na.length >= 2) artists.add(na);
    }
    const idxObj = { ids, vids, sigs, titles, artists };
    try {
      Object.defineProperty(list, '_fastLookupIndex', { value: idxObj, writable: true, configurable: true });
      Object.defineProperty(list, '_fastLookupStamp', { value: cacheStamp, writable: true, configurable: true });
    } catch (_) {}
    return idxObj;
  }

  // =========================================================================
  // 1. SESSION BLOOM FILTER & ANTI-FATIGUE ENGINE (100 CANCIONES + MAX 2 ARTISTA)
  // =========================================================================
  class SessionBloomFilter {
    constructor(maxHistory = 100) {
      this.maxHistory = maxHistory;
      this.recentIds = [];
      this.recentArtists = [];
      this.bitSet = new Uint32Array(64); // 2048 bits
    }

    _hash1(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return Math.abs(h) % 2048;
    }

    _hash2(str) {
      let h = 5381;
      for (let i = 0; i < str.length; i++) {
        h = ((h << 5) + h) ^ str.charCodeAt(i);
      }
      return Math.abs(h) % 2048;
    }

    _setBit(bitIdx) {
      const word = (bitIdx / 32) | 0;
      const mask = 1 << (bitIdx % 32);
      this.bitSet[word] |= mask;
    }

    _rebuildBitSet() {
      this.bitSet.fill(0);
      for (const id of this.recentIds) {
        this._setBit(this._hash1(id));
        this._setBit(this._hash2(id));
      }
    }

    loadFromIds(idsArray) {
      if (!Array.isArray(idsArray)) return;
      this.recentIds = idsArray.map(x => String(x || '').trim()).filter(Boolean).slice(-this.maxHistory);
      this._rebuildBitSet();
    }

    markSeen(trackId, artistName = '') {
      const cleanId = String(trackId || '').trim();
      if (cleanId) {
        const existingIdx = this.recentIds.indexOf(cleanId);
        if (existingIdx !== -1) this.recentIds.splice(existingIdx, 1);
        this.recentIds.push(cleanId);
        if (this.recentIds.length > this.maxHistory) {
          this.recentIds.shift();
          this._rebuildBitSet();
        } else {
          this._setBit(this._hash1(cleanId));
          this._setBit(this._hash2(cleanId));
        }
      }
      const normArtist = String(artistName || '').trim().toLowerCase();
      if (normArtist) {
        this.recentArtists.push(normArtist);
        if (this.recentArtists.length > 10) this.recentArtists.shift();
      }
    }

    hasSeenRecently(trackId) {
      const cleanId = String(trackId || '').trim();
      if (!cleanId) return false;
      const b1 = this._hash1(cleanId);
      const b2 = this._hash2(cleanId);
      const hit1 = (this.bitSet[(b1 / 32) | 0] & (1 << (b1 % 32))) !== 0;
      const hit2 = (this.bitSet[(b2 / 32) | 0] & (1 << (b2 % 32))) !== 0;
      if (!hit1 || !hit2) return false;
      return this.recentIds.includes(cleanId);
    }

    wouldViolateArtistCap(artistName, tailArtists = null) {
      const norm = String(artistName || '').trim().toLowerCase();
      if (!norm || norm === 'artista' || norm === 'youtube') return false;
      const list = Array.isArray(tailArtists) ? tailArtists : this.recentArtists;
      if (list.length < 2) return false;
      const a1 = String(list[list.length - 1] || '').trim().toLowerCase();
      const a2 = String(list[list.length - 2] || '').trim().toLowerCase();
      return a1 === norm && a2 === norm;
    }

    exportIds() {
      return [...this.recentIds];
    }
  }

  // =========================================================================
  // 2. EXTERNAL MUSIC GRAPH SERVICE (iTunes, Deezer, MusicBrainz/ListenBrainz, Last.fm)
  // =========================================================================
  class ExternalMusicGraphService {
    constructor() {
      this.metaCache = new Map();
      this.similarCache = new Map();
      this.inflightMeta = new Map();
      this._loadPersistedCache();
    }

    _loadPersistedCache() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_GRAPH_CACHE);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const entries = Object.entries(parsed).slice(-250);
          for (const [k, v] of entries) {
            if (v && (v.previewUrl || v.artworkUrl600)) {
              this.metaCache.set(k, v);
            }
          }
        }
      } catch (_) {}
    }

    _savePersistedCache() {
      try {
        const obj = {};
        const entries = Array.from(this.metaCache.entries()).slice(-180);
        for (const [k, v] of entries) {
          obj[k] = v;
        }
        localStorage.setItem(STORAGE_KEY_GRAPH_CACHE, JSON.stringify(obj));
      } catch (_) {}
    }

    _normKey(title, artist) {
      const t = String(title || '').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, ' ').trim();
      const a = String(artist || '').toLowerCase().replace(/[^a-z0-9áéíóúñü]+/gi, ' ').trim();
      return `${t}__${a}`;
    }

    getCachedTrackMeta(title, artist) {
      return this.metaCache.get(this._normKey(title, artist)) || null;
    }

    /**
     * Enriquesce una canción en vivo conectando con iTunes Search API (600x600 + previewUrl + género + década)
     * y Deezer Public API (vía servidor + proxy) en paralelo.
     */
    async enrichTrackMetadata(track) {
      if (!track) return null;
      const rawTitle = String(track.title || '').trim();
      const rawArtist = String(track.artist || '').replace(/^YouTube$/i, '').trim();
      if (!rawTitle) return null;

      const key = this._normKey(rawTitle, rawArtist);
      if (this.metaCache.has(key)) {
        const hit = this.metaCache.get(key);
        this._applyEnrichedToTrack(track, hit);
        return hit;
      }

      if (this.inflightMeta.has(key)) {
        const res = await this.inflightMeta.get(key);
        if (res) this._applyEnrichedToTrack(track, res);
        return res;
      }

      const promise = (async () => {
        const searchQ = `${rawTitle} ${rawArtist}`.trim();
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';

        // Tarea 1: iTunes Search API directa desde cliente (600x600bb + previewUrl + primaryGenreName + releaseDate)
        const itunesClientTask = (async () => {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 1600);
          try {
            const url = `https://itunes.apple.com/search?term=${encodeURIComponent(searchQ)}&media=music&entity=song&limit=5&country=ES`;
            const resp = await fetch(url, { signal: ctrl.signal });
            clearTimeout(tid);
            if (!resp.ok) throw new Error('itunes_http');
            const data = await resp.json();
            const results = Array.isArray(data?.results) ? data.results : [];
            for (const item of results) {
              if (!item || (!item.artworkUrl100 && !item.trackTimeMillis)) continue;
              const art600 = item.artworkUrl100
                ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                : '';
              const relYear = item.releaseDate ? parseInt(String(item.releaseDate).slice(0, 4), 10) : null;
              return {
                previewUrl: '',
                artworkUrl600: art600,
                genre: item.primaryGenreName || '',
                releaseYear: Number.isFinite(relYear) ? relYear : null,
                album: item.collectionName || '',
                durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 180,
                source: 'itunes_api'
              };
            }
          } catch (_) {
            clearTimeout(tid);
          }
          throw new Error('no_itunes');
        })();

        // Tarea 2: Servidor (/api/v1/audio/instant_preview) — lazy fallback (0 bytes Render salvo que iTunes cliente falle)
        const serverDeezerItunesTask = async () => {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 1800);
          try {
            const vidParam = track.videoId ? `&videoId=${encodeURIComponent(track.videoId)}` : '';
            const resp = await fetch(`${baseUrl}/api/v1/audio/instant_preview?title=${encodeURIComponent(rawTitle)}&artist=${encodeURIComponent(rawArtist)}${vidParam}`, {
              signal: ctrl.signal
            });
            clearTimeout(tid);
            if (!resp.ok) throw new Error('srv_http');
            const data = await resp.json();
            if (data && (data.artworkUrl600 || data.artworkUrl || data.durationSec)) {
              const art600 = data.artworkUrl600 || (data.artworkUrl ? data.artworkUrl.replace('300x300bb', '600x600bb').replace('100x100bb', '600x600bb') : '');
              return {
                previewUrl: '',
                artworkUrl600: art600,
                genre: data.genre || '',
                releaseYear: data.releaseYear || null,
                album: data.album || '',
                durationSec: data.durationSec || 180,
                source: data.source || 'deezer_api'
              };
            }
          } catch (_) {
            clearTimeout(tid);
          }
          throw new Error('no_srv');
        };

        // Cliente-primero (0 bytes en Render): consultar iTunes Search API directa y solo usar el servidor como respaldo si falla
        let winner = null;
        try {
          winner = await itunesClientTask;
        } catch (_) {
          try {
            winner = await serverDeezerItunesTask();
          } catch (__) {
            winner = null;
          }
        }

        if (winner) {
          this.metaCache.set(key, winner);
          if (this.metaCache.size % 10 === 0) this._savePersistedCache();
          this._applyEnrichedToTrack(track, winner);
          if (window._resolvedSongArtworkMap && winner.artworkUrl600) {
            const normTA = typeof window.normalizeSearchText === 'function'
              ? `${window.normalizeSearchText(rawTitle)}__${window.normalizeSearchText(rawArtist)}`
              : key;
            window._resolvedSongArtworkMap.set(normTA, winner.artworkUrl600);
          }
          return winner;
        }

        return null;
      })();

      this.inflightMeta.set(key, promise);
      try {
        return await promise;
      } finally {
        this.inflightMeta.delete(key);
      }
    }

    _applyEnrichedToTrack(track, meta) {
      if (!track || !meta) return;
      if (meta.artworkUrl600) {
        const curThumb = String(track.thumbnail || track.cover_url || '');
        if (!curThumb || curThumb === './app_logo.png' || curThumb.startsWith('data:image/svg+xml') || curThumb.includes('300x300bb') || curThumb.includes('100x100bb') || /i\.ytimg\.com/i.test(curThumb)) {
          track.thumbnail = meta.artworkUrl600;
          track.cover_url = meta.artworkUrl600;
        }
        track.artworkUrl600 = meta.artworkUrl600;
      }
      if (meta.genre && !track.genre) track.genre = meta.genre;
      if (meta.releaseYear && !track.releaseYear) track.releaseYear = meta.releaseYear;
      if (meta.album && !track.album) track.album = meta.album;
      if (meta.durationSec && (!track.durationSec || track.durationSec === 180)) {
        track.durationSec = meta.durationSec;
      }
    }

    /**
     * Consulta ListenBrainz / MusicBrainz, Last.fm (track.getSimilar / artist.getSimilar) y Deezer Related
     * y los cruza con nuestro catálogo y con YouTube.
     */
    async fetchSimilarTracksFromGraph(seedTrack) {
      if (!seedTrack) return [];
      const title = String(seedTrack.title || '').trim();
      const artist = String(seedTrack.artist || '').replace(/^YouTube$/i, '').trim();
      const key = this._normKey(title, artist);

      if (this.similarCache.has(key)) {
        return this.similarCache.get(key);
      }

      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
      const externalTracks = [];
      const seen = new Set();

      const addExt = (item) => {
        if (!item || !item.title) return;
        const k = this._normKey(item.title, item.artist || '');
        if (seen.has(k) || k === key) return;
        seen.add(k);
        externalTracks.push(item);
      };

      // 1. Endpoint unificado del servidor (/api/v1/music-graph/similar: Deezer Related + MusicBrainz + Last.fm)
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 3200);
        const resp = await fetch(`${baseUrl}/api/v1/music-graph/similar?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`, {
          signal: ctrl.signal
        });
        clearTimeout(tid);
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data?.similarTracks)) {
            for (const st of data.similarTracks) addExt(st);
          }
        }
      } catch (_) {}

      // 2. Consulta directa desde cliente a iTunes por artista y género relacionado si necesitamos más pistas
      if (externalTracks.length < 8 && artist) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 1800);
          const itResp = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(artist)}&media=music&entity=song&limit=10&country=ES`, {
            signal: ctrl.signal
          });
          clearTimeout(tid);
          if (itResp.ok) {
            const itData = await itResp.json();
            for (const item of (itData?.results || [])) {
              if (!item || !item.trackName) continue;
              addExt({
                title: item.trackName,
                artist: item.artistName,
                previewUrl: '',
                artworkUrl600: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '',
                genre: item.primaryGenreName || '',
                releaseYear: item.releaseDate ? parseInt(String(item.releaseDate).slice(0, 4), 10) : null,
                durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 180,
                source: 'itunes_artist_graph'
              });
            }
          }
        } catch (_) {}
      }

      this.similarCache.set(key, externalTracks);
      return externalTracks;
    }
  }

  // =========================================================================
  // 3. ANALOG DNA ENGINE (VECTOR 8D + SIMILITUD DE COSENO + UCB1 BANDIT + 4 DIALES)
  // =========================================================================
  /**
   * Dimensiones del Vector 8D:
   *  [0] BPM_Norm                  (0.0 = 60 BPM lento -> 1.0 = 180+ BPM rápido)
   *  [1] Energy                    (0.0 = Calma/Nocturno -> 1.0 = Alta Tensión/Frenético)
   *  [2] Era_Decade                (0.0 = Clásico/1920s-60s -> 0.5 = 80s -> 1.0 = 2020s)
   *  [3] Vocal_Weight              (0.0 = 100% Instrumental/Piano Solo -> 1.0 = 100% Vocal)
   *  [4] Rock_Affinity             (0.0 -> 1.0)
   *  [5] Electronic_Affinity       (0.0 -> 1.0)
   *  [6] Pop_Latin_Affinity        (0.0 -> 1.0)
   *  [7] Classical_Piano_Affinity  (0.0 -> 1.0)
   */
  class AnalogDNAEngine {
    constructor(graphService) {
      this.graphService = graphService;
      this.bloomFilter = new SessionBloomFilter(100);

      // Perfil por defecto equilibrado con toque de lujo Steinway/Vegas
      this.userVector = [0.55, 0.60, 0.62, 0.65, 0.52, 0.45, 0.58, 0.58];
      this.sessionPenaltyVector = [0, 0, 0, 0, 0, 0, 0, 0];

      // 4 Preferencias Musicales (0 a 100) + Opciones "No me importa" (dontCare)
      this.dials = {
        discovery: 35, // 0 = Mis gustos seguros, 100 = Sorpréndeme (UCB1 exploration)
        energy: 60,    // 0 = Calma/Adagio, 100 = Alta Energía/Presto
        era: 55,       // 0 = Vintage 1928-1977, 50 = 80s-90s, 100 = Actual 2000s-2026
        vocal: 55      // 0 = Instrumental/Piano Solo, 100 = Vocal/Himnos
      };

      this.dontCare = {
        era: false,
        energy: false,
        vocal: false,
        discovery: false
      };

      this.likes = new Set();
      this.dislikes = new Set();
      this.longListens = new Set();
      this.highAccuracyPlays = new Set();
      this.cooldownMap = new Map(); // { key -> timestampMs } para no repetir canciones durante 3 meses (90 días)
      this.lastLikedTrack = null;
      this.totalSwipes = 0;

      // Multi-Armed Bandit (UCB1) brazos por clúster estilístico
      this.banditArms = {
        rock: { pulls: 2, rewardSum: 1.3 },
        electronic: { pulls: 2, rewardSum: 1.2 },
        pop_latin: { pulls: 2, rewardSum: 1.4 },
        classical_piano: { pulls: 2, rewardSum: 1.4 },
        retro_vegas: { pulls: 2, rewardSum: 1.35 },
        virtuoso_mania: { pulls: 2, rewardSum: 1.2 }
      };

      this.loadFromStorage();
    }

    _pruneCooldownMap() {
      const now = Date.now();
      for (const [k, ts] of this.cooldownMap.entries()) {
        if (!ts || (now - Number(ts)) > THREE_MONTHS_COOLDOWN_MS) {
          this.cooldownMap.delete(k);
        }
      }
    }

    putTrackOnCooldown(track) {
      if (!track) return;
      const now = Date.now();
      const id = String(track.id || '').trim();
      if (id) this.cooldownMap.set(`id:${id}`, now);
      if (track.videoId) this.cooldownMap.set(`vid:${String(track.videoId).trim()}`, now);
      const sig = getCanonicalSongSignature(track.title, track.artist, track);
      if (sig) this.cooldownMap.set(`sig:${sig}`, now);
    }

    isTrackOnCooldown(track) {
      if (!track) return false;
      if (this.cooldownMap.size === 0) return false;
      const now = Date.now();
      const checkKey = (k) => {
        if (!k || !this.cooldownMap.has(k)) return false;
        const ts = Number(this.cooldownMap.get(k)) || 0;
        if (now - ts <= THREE_MONTHS_COOLDOWN_MS) return true;
        this.cooldownMap.delete(k);
        return false;
      };
      const id = String(track.id || '').trim();
      if (id && checkKey(`id:${id}`)) return true;
      if (track.videoId && checkKey(`vid:${String(track.videoId).trim()}`)) return true;
      const sig = getCanonicalSongSignature(track.title, track.artist, track);
      if (sig && checkKey(`sig:${sig}`)) return true;
      return false;
    }

    loadFromStorage() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_DNA);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return;
        if (Array.isArray(data.vector) && data.vector.length === 8) {
          this.userVector = data.vector.map(v => Math.max(0.05, Math.min(0.98, Number(v) || 0.5)));
        }
        if (data.dials && typeof data.dials === 'object') {
          this.dials.discovery = Math.max(0, Math.min(100, Number(data.dials.discovery ?? 35)));
          this.dials.energy = Math.max(0, Math.min(100, Number(data.dials.energy ?? 60)));
          this.dials.era = Math.max(0, Math.min(100, Number(data.dials.era ?? 55)));
          this.dials.vocal = Math.max(0, Math.min(100, Number(data.dials.vocal ?? 55)));
        }
        if (data.dontCare && typeof data.dontCare === 'object') {
          this.dontCare.era = Boolean(data.dontCare.era);
          this.dontCare.energy = Boolean(data.dontCare.energy);
          this.dontCare.vocal = Boolean(data.dontCare.vocal);
          this.dontCare.discovery = Boolean(data.dontCare.discovery);
        }
        if (Array.isArray(data.likes)) this.likes = new Set(data.likes);
        if (Array.isArray(data.dislikes)) this.dislikes = new Set(data.dislikes);
        if (data.cooldown_entries && typeof data.cooldown_entries === 'object') {
          for (const [k, ts] of Object.entries(data.cooldown_entries)) {
            this.cooldownMap.set(k, Number(ts) || 0);
          }
          this._pruneCooldownMap();
        }
        if (Array.isArray(data.session_bloom_ids)) {
          this.bloomFilter.loadFromIds(data.session_bloom_ids);
        }
        if (data.bandit_arms && typeof data.bandit_arms === 'object') {
          for (const [k, v] of Object.entries(data.bandit_arms)) {
            if (this.banditArms[k] && v && typeof v === 'object') {
              this.banditArms[k].pulls = Math.max(1, Number(v.pulls) || 2);
              this.banditArms[k].rewardSum = Math.max(0, Number(v.rewardSum) || 1.0);
            }
          }
        }
        if (data.last_liked_track && typeof data.last_liked_track === 'object') {
          this.lastLikedTrack = {
            ...data.last_liked_track,
            title: repairSpanishBrokenAccents(data.last_liked_track.title || ''),
            artist: repairSpanishBrokenAccents(data.last_liked_track.artist || '')
          };
        }
        this.totalSwipes = Math.max(0, Number(data.total_swipes) || 0);
      } catch (_) {}
    }

    saveToStorage(syncCloud = true) {
      const payload = this.exportSnapshot();
      try {
        localStorage.setItem(STORAGE_KEY_DNA, JSON.stringify(payload));
      } catch (_) {}
      if (syncCloud && typeof window.scheduleCloudProfileSync === 'function') {
        window.scheduleCloudProfileSync();
      }
    }

    exportSnapshot() {
      this._pruneCooldownMap();
      const cooldownObj = {};
      for (const [k, ts] of Array.from(this.cooldownMap.entries()).slice(-800)) {
        cooldownObj[k] = ts;
      }
      return {
        vector: this.userVector.map(v => +Number(v).toFixed(4)),
        dials: { ...this.dials },
        dontCare: { ...this.dontCare },
        likes: Array.from(this.likes).slice(-300),
        dislikes: Array.from(this.dislikes).slice(-200),
        cooldown_entries: cooldownObj,
        session_bloom_ids: this.bloomFilter.exportIds(),
        total_swipes: this.totalSwipes,
        bandit_arms: this.banditArms,
        last_liked_track: this.lastLikedTrack,
        updated_at: new Date().toISOString()
      };
    }

    importFromCloudProfile(musicDnaObj) {
      if (!musicDnaObj || typeof musicDnaObj !== 'object') return;
      if (Array.isArray(musicDnaObj.vector) && musicDnaObj.vector.length === 8) {
        this.userVector = musicDnaObj.vector.map(v => Math.max(0.05, Math.min(0.98, Number(v) || 0.5)));
      }
      if (musicDnaObj.dials && typeof musicDnaObj.dials === 'object') {
        this.dials = {
          discovery: Math.max(0, Math.min(100, Number(musicDnaObj.dials.discovery ?? this.dials.discovery))),
          energy: Math.max(0, Math.min(100, Number(musicDnaObj.dials.energy ?? this.dials.energy))),
          era: Math.max(0, Math.min(100, Number(musicDnaObj.dials.era ?? this.dials.era))),
          vocal: Math.max(0, Math.min(100, Number(musicDnaObj.dials.vocal ?? this.dials.vocal)))
        };
      }
      if (musicDnaObj.dontCare && typeof musicDnaObj.dontCare === 'object') {
        this.dontCare = {
          era: Boolean(musicDnaObj.dontCare.era ?? this.dontCare.era),
          energy: Boolean(musicDnaObj.dontCare.energy ?? this.dontCare.energy),
          vocal: Boolean(musicDnaObj.dontCare.vocal ?? this.dontCare.vocal),
          discovery: Boolean(musicDnaObj.dontCare.discovery ?? this.dontCare.discovery)
        };
      }
      if (Array.isArray(musicDnaObj.likes)) {
        for (const l of musicDnaObj.likes) this.likes.add(String(l));
      }
      if (Array.isArray(musicDnaObj.dislikes)) {
        for (const d of musicDnaObj.dislikes) this.dislikes.add(String(d));
      }
      if (Array.isArray(musicDnaObj.session_bloom_ids)) {
        this.bloomFilter.loadFromIds(musicDnaObj.session_bloom_ids);
      }
      if (musicDnaObj.last_liked_track) {
        this.lastLikedTrack = {
          ...musicDnaObj.last_liked_track,
          title: repairSpanishBrokenAccents(musicDnaObj.last_liked_track.title || ''),
          artist: repairSpanishBrokenAccents(musicDnaObj.last_liked_track.artist || '')
        };
      }
      this.saveToStorage(false);
    }

    _stableHash01(str) {
      const s = String(str || '');
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return ((h >>> 0) % 10000) / 10000;
    }

    encodeTrackVector(track) {
      if (track && Array.isArray(track._dnaVector8D) && track._dnaVector8D.length === 8) {
        return track._dnaVector8D;
      }
      const title = repairSpanishBrokenAccents(String(track?.title || '')).toLowerCase();
      const artist = repairSpanishBrokenAccents(String(track?.artist || '')).toLowerCase();
      const genre = String(track?.genre || track?.category || track?.source_name || '').toLowerCase();
      const combined = `${title} ${artist} ${genre}`;
      const sigHash = this._stableHash01(`${artist}||${title}`);
      const notesNorm = Math.max(0, Math.min(1, ((Number(track?.total_notes) || 320) - 140) / 520));

      let rawBpm = Number(track?.bpm) || (98 + Math.round(sigHash * 54));
      if (rawBpm === 120) {
        rawBpm = 104 + Math.round(sigHash * 38);
      }
      while (rawBpm > 205) rawBpm *= 0.5;
      while (rawBpm < 58) rawBpm *= 2.0;
      const bpmNorm = Math.max(0.08, Math.min(0.98, (rawBpm - 60) / 135));

      let rockAff = 0.14 + (sigHash * 0.06);
      let elecAff = 0.11 + (((sigHash * 7) % 1) * 0.06);
      let popLatinAff = 0.18 + (((sigHash * 13) % 1) * 0.07);
      let classicalPianoAff = 0.16 + (notesNorm * 0.08);

      if (/\b(rock|metal|punk|grunge|indie|ac\/dc|queen|metallica|nirvana|linkin park|guns n|bon jovi|system of a down|evanescence|green day|red hot|offspring|slipknot|avenged|foo fighters|europe|beatles|rolling stones|blink|soundgarden|verve|heroes del silencio|héroes del silencio|soda stereo|extremoduro|platero|fito|mago de oz|mägo de oz|rata blanca|attaque|dragonforce|sober|sôber|marea|barricada|loquillo|hombres g|enanitos verdes|la fuga|pereza|celtas cortos|dover|muse|coldplay|u2|oasis|blur|radiohead|the cure|the killers|arctic monkeys|rammstein|iron maiden|scorpions|deep purple|led zeppelin|aerosmith)\b/i.test(combined)) {
        rockAff = 0.84 + (notesNorm * 0.10) + (sigHash * 0.05);
      }
      if (/\b(electronic|edm|phonk|dance|house|trance|techno|dubstep|dnb|synth|disco|kordhell|dvrst|alan walker|avicii|skrillex|thefatrat|martin garrix|marshmello|vicetone|dj snake|deadmau5|zedd|gabry ponte|camellia|kobaryo|usao|t\+pazolite|laur|lapix|xi|kurokotei|david guetta|calvin harris|daft punk|tiesto|armin|swedish house|kygo|galantis|clean bandit|eiffel 65|gala|corona|cascada|basshunter|boney m|abba|modern talking|depeche mode|pet shop boys|new order)\b/i.test(combined)) {
        elecAff = 0.86 + (bpmNorm * 0.08) + (sigHash * 0.05);
      }
      if (/\b(pop|latin|español|balada|rumba|flamenco|reggaeton|urbano|bachata|salsa|cumbia|dua lipa|weeknd|bad bunny|billie eilish|bizarrap|quevedo|harry styles|olivia rodrigo|bruno mars|rauw|rosalia|rosalía|shakira|lady gaga|taylor swift|ed sheeran|post malone|maroon 5|adele|katy perry|britney|juanes|alejandro sanz|alejandro fernández|luis miguel|camilo sesto|nino bravo|juan gabriel|bustamante|mecano|mana|maná|calamaro|laura pausini|chayanne|bisbal|melendi|estopa|canto del loco|oreja de van gogh|reik|camila|cristian castro|mon laferte|abel pintos|pablo alboran|pablo alborán|aitana|lola indigo|sebastián yatra|morat|manuel turizo|karol g|maluma|j balvin|ozuna|daddy yankee|don omar|wisin|yandel|romeo santos|marc anthony|juan luis guerra|rocío|raphael|julio iglesias|josé luis perales|miguel bosé|alaska|amaral|jarabe de palo|efectos|sin bandera|jesse|ha\*ash|carlos vives|enrique iglesias|ricky martin|thalía|paulina rubio|gloria trevi|natalia lafourcade|julieta venegas)\b/i.test(combined)) {
        popLatinAff = 0.84 + ((1 - Math.abs(bpmNorm - 0.45)) * 0.08) + (sigHash * 0.06);
      }
      if (/\b(piano|chopin|beethoven|debussy|liszt|mozart|rachmaninoff|satie|pachelbel|yiruma|einaudi|nocturne|sonata|clair de lune|campanella|rhapsody|prelude|waltz|gymnopedie|sinatra|billy joel|elton john|ray charles|nina simone|brubeck|louis armstrong|elvis|jazz|lounge|classical|clasica|clásica|balada|soundtrack|el rey león|aladdín|la sirenita|vaiana|tarzán|bocelli|céline dion|whitney houston|mariah carey)\b/i.test(combined)) {
        classicalPianoAff = 0.85 + (notesNorm * 0.08) + (sigHash * 0.05);
      }

      let vocalWeight = 0.76 + (sigHash * 0.06);
      if (classicalPianoAff >= 0.85 && !/\b(sinatra|billy joel|elton john|elvis|queen|ray charles|nina simone|bocelli|céline|whitney|mariah|rey león|aladdín|sirenita|vaiana|tarzán)\b/i.test(combined)) {
        vocalWeight = 0.08 + (sigHash * 0.04);
      } else if (/\b(instrumental|nocturne|sonata|symphony|ost|megalovania|bfg division|sweden|sealed vessel|camellia|kobaryo|freedom dive|galaxy collapse)\b/i.test(combined)) {
        vocalWeight = 0.12 + (sigHash * 0.05);
      } else if (elecAff >= 0.85 && !/\b(avicii|alan walker|zedd|marshmello|david guetta|calvin harris|daft punk|abba|boney m)\b/i.test(combined)) {
        vocalWeight = 0.30 + (sigHash * 0.06);
      }

      let eraDecade = 0.58 + (sigHash * 0.16);
      const year = Number(track?.releaseYear) || 0;
      if (year > 1900) {
        eraDecade = Math.max(0.05, Math.min(0.98, (year - 1955) / 70));
      } else if (/\b(chopin|beethoven|mozart|liszt|debussy|rachmaninoff|satie|pachelbel)\b/i.test(combined)) {
        eraDecade = 0.08;
      } else if (/\b(sinatra|elvis|beatles|rolling stones|louis armstrong|ray charles|nina simone|brubeck|camilo sesto|nino bravo|raphael|julio iglesias|mocedades|dúo dinámico|marisol|rocío)\b/i.test(combined)) {
        eraDecade = 0.28 + (sigHash * 0.08);
      } else if (/\b(ac\/dc|bon jovi|guns n|metallica|nirvana|mecano|heroes del silencio|héroes del silencio|soda stereo|luis miguel|europe|toto|hombres g|alaska|loquillo|enanitos verdes|queen|michael jackson|madonna|a-ha|depeche mode)\b/i.test(combined)) {
        eraDecade = 0.48 + (sigHash * 0.10);
      } else if (/\b(dua lipa|weeknd|bad bunny|billie eilish|bizarrap|quevedo|olivia rodrigo|rosalia|rosalía|kordhell|dvrst|taylor swift|aitana|lola indigo|rauw|karol g|sebastián yatra|morat)\b/i.test(combined)) {
        eraDecade = 0.88 + (sigHash * 0.08);
      }

      let energy = (bpmNorm * 0.38) + (rockAff * 0.22) + (elecAff * 0.22) + (notesNorm * 0.12) + 0.12;
      if (/\b(nocturne|clair de lune|gymnopedie|lullaby|balada|wonderful world|can't help falling|my way|river flows|nuvole bianche|abrázame|dediqué)\b/i.test(combined)) {
        energy = Math.min(energy, 0.34);
      } else if (/\b(metal|phonk|hardcore|through the fire|master of puppets|duality|bangarang|bfg division|camellia|thunder|back in black|fiesta pagana|molinos de viento)\b/i.test(combined)) {
        energy = Math.max(energy, 0.88);
      }
      energy = Math.max(0.10, Math.min(0.98, energy));

      const vec = [
        +Math.min(0.98, bpmNorm).toFixed(4),
        +Math.min(0.98, energy).toFixed(4),
        +Math.min(0.98, eraDecade).toFixed(4),
        +Math.min(0.98, vocalWeight).toFixed(4),
        +Math.min(0.98, rockAff).toFixed(4),
        +Math.min(0.98, elecAff).toFixed(4),
        +Math.min(0.98, popLatinAff).toFixed(4),
        +Math.min(0.98, classicalPianoAff).toFixed(4)
      ];
      if (track && typeof track === 'object') {
        track._dnaVector8D = vec;
        track._dnaCluster = this._inferClusterFromVector(vec, combined);
      }
      return vec;
    }

    _inferClusterFromVector(vec, combinedStr = '') {
      if (vec[7] >= 0.78 && vec[4] < 0.70 && vec[5] < 0.70) return vec[2] <= 0.4 ? 'classical_piano' : 'retro_vegas';
      if (vec[5] >= 0.78) return vec[1] >= 0.85 ? 'virtuoso_mania' : 'electronic';
      if (vec[4] >= 0.78) return 'rock';
      if (vec[6] >= 0.72) return 'pop_latin';
      if (/\b(vegas|sinatra|elvis|jazz|lounge)\b/i.test(combinedStr)) return 'retro_vegas';
      return 'pop_latin';
    }

    getEffectiveTargetVector() {
      const u = [...this.userVector];
      const energyDialNorm = this.dials.energy / 100;
      const eraDialNorm = this.dials.era / 100;
      const vocalDialNorm = this.dials.vocal / 100;

      if (!this.dontCare.energy) {
        u[0] = Math.max(0.05, Math.min(0.98, u[0] * 0.45 + energyDialNorm * 0.55));
        u[1] = Math.max(0.05, Math.min(0.98, u[1] * 0.40 + energyDialNorm * 0.60));
      }
      if (!this.dontCare.era) {
        u[2] = Math.max(0.05, Math.min(0.98, u[2] * 0.40 + eraDialNorm * 0.60));
      }
      if (!this.dontCare.vocal) {
        u[3] = Math.max(0.05, Math.min(0.98, u[3] * 0.35 + vocalDialNorm * 0.65));
        if (vocalDialNorm < 0.35) {
          u[7] = Math.min(0.98, u[7] + (0.35 - vocalDialNorm) * 0.85);
        }
      }

      for (let i = 0; i < 8; i++) {
        u[i] = Math.max(0.05, Math.min(0.98, u[i] - (this.sessionPenaltyVector[i] || 0)));
      }
      return u;
    }

    /**
     * Calcula el vector centroide 8D de todas las canciones de una playlist
     */
    computePlaylistCentroidVector(tracks = [], playlistTitle = '') {
      if (!Array.isArray(tracks) || tracks.length === 0) {
        if (playlistTitle) {
          return this.encodeTrackVector({ title: playlistTitle, artist: '', genre: playlistTitle });
        }
        return this.getEffectiveTargetVector();
      }
      const sum = [0, 0, 0, 0, 0, 0, 0, 0];
      let validCount = 0;
      for (const tr of tracks) {
        if (!tr) continue;
        const v = this.encodeTrackVector(tr);
        for (let i = 0; i < 8; i++) {
          sum[i] += Number(v[i]) || 0.5;
        }
        validCount++;
      }
      if (validCount === 0) return this.getEffectiveTargetVector();
      return sum.map(val => +(val / validCount).toFixed(3));
    }

    /**
     * Puntúa una canción específicamente para una Playlist X basándose en todas las canciones de esa playlist
     */
    scoreTrackForPlaylist(track, playlistObj, centroidVec = null) {
      if (!track) return 0;
      const plTracks = Array.isArray(playlistObj?.tracks) ? playlistObj.tracks : [];
      const effCentroid = centroidVec || this.computePlaylistCentroidVector(plTracks, playlistObj?.title || '');
      const trackVec = this.encodeTrackVector(track);
      const cosSim = this.cosineSimilarity(effCentroid, trackVec, true);

      let artistBonus = 0;
      if (plTracks.length > 0) {
        const idxObj = buildTrackListLookupIndex(plTracks);
        const normArt = track._normArtist !== undefined ? track._normArtist : normalizeSongPart(track.artist, true);
        if (normArt && idxObj.artists.has(normArt)) {
          artistBonus = 0.16;
        }
      }

      let penalty = 0;
      if (this.dislikes.has(String(track.id))) penalty = 0.35;

      return cosSim + artistBonus - penalty;
    }

    cosineSimilarity(vecA, vecB, ignoreDontCare = false) {
      let dot = 0;
      let normA = 0;
      let normB = 0;
      for (let i = 0; i < 8; i++) {
        if (!ignoreDontCare) {
          if (this.dontCare.energy && (i === 0 || i === 1)) continue;
          if (this.dontCare.era && i === 2) continue;
          if (this.dontCare.vocal && i === 3) continue;
        }
        const a = Number(vecA[i]) || 0;
        const b = Number(vecB[i]) || 0;
        dot += a * b;
        normA += a * a;
        normB += b * b;
      }
      if (normA <= 1e-9 || normB <= 1e-9) return 0.5;
      return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
    }

    scoreTrackForRecommendation(track, targetVec = null) {
      const effUserVec = targetVec || this.getEffectiveTargetVector();
      const trackVec = this.encodeTrackVector(track);
      const cosSim = this.cosineSimilarity(effUserVec, trackVec, false);

      const cluster = track._dnaCluster || 'pop_latin';
      const arm = this.banditArms[cluster] || { pulls: 2, rewardSum: 1.2 };
      const totalPulls = Object.values(this.banditArms).reduce((acc, a) => acc + (a.pulls || 1), 0);

      const discoveryRatio = this.dontCare.discovery ? 0.55 : (this.dials.discovery / 100);
      const c = 0.15 + discoveryRatio * 1.45;
      const meanReward = arm.rewardSum / Math.max(1, arm.pulls);
      const ucbBonus = Math.min(1.25, meanReward + c * Math.sqrt((2 * Math.log(totalPulls + 1)) / Math.max(1, arm.pulls)));

      const exploitWeight = 1 - (discoveryRatio * 0.48);
      const exploreWeight = discoveryRatio * 0.48;
      let finalScore = (cosSim * exploitWeight) + ((ucbBonus / 1.25) * exploreWeight);

      if (this.dislikes.has(String(track.id))) {
        finalScore -= 0.35;
      }

      const matchPct = Math.round(Math.max(58, Math.min(99, cosSim * 100)));
      track._dnaMatchPct = matchPct;
      track._ucbScore = finalScore;
      return finalScore;
    }

    _reinforceVector(track, learningRate, banditReward) {
      const vec = this.encodeTrackVector(track);
      for (let i = 0; i < 8; i++) {
        this.userVector[i] = Math.max(0.05, Math.min(0.98, this.userVector[i] * (1 - learningRate) + vec[i] * learningRate));
        this.sessionPenaltyVector[i] = Math.max(0, (this.sessionPenaltyVector[i] || 0) * 0.65);
      }
      const cluster = track._dnaCluster || 'pop_latin';
      if (!this.banditArms[cluster]) {
        this.banditArms[cluster] = { pulls: 1, rewardSum: 0.5 };
      }
      this.banditArms[cluster].pulls += 1;
      this.banditArms[cluster].rewardSum += Math.max(0, Math.min(1.5, banditReward));
    }

    recordLike(track) {
      if (!track) return;
      const id = String(track.id || '');
      if (id) {
        this.likes.add(id);
        this.dislikes.delete(id);
      }
      this.putTrackOnCooldown(track);
      this.totalSwipes += 1;
      this.lastLikedTrack = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        thumbnail: track.thumbnail || track.cover_url || './app_logo.png'
      };
      this._reinforceVector(track, 0.18, 1.0);
      this.saveToStorage(true);
    }

    recordPass(track) {
      if (!track) return;
      const id = String(track.id || '');
      if (id && !this.likes.has(id)) {
        this.dislikes.add(id);
      }
      this.putTrackOnCooldown(track);
      this.totalSwipes += 1;
      const vec = this.encodeTrackVector(track);
      for (let i = 0; i < 8; i++) {
        if (vec[i] > 0.65) {
          this.sessionPenaltyVector[i] = Math.min(0.32, (this.sessionPenaltyVector[i] || 0) + 0.06);
        }
      }
      const cluster = track._dnaCluster || 'pop_latin';
      if (this.banditArms[cluster]) {
        this.banditArms[cluster].pulls += 1;
        this.banditArms[cluster].rewardSum += 0.1;
      }
      this.saveToStorage(true);
    }

    recordLongListen(track) {
      if (!track || !track.id) return;
      const id = String(track.id);
      if (this.longListens.has(id)) return;
      this.longListens.add(id);
      this._reinforceVector(track, 0.14, 0.85);
      this.saveToStorage(true);
    }

    recordHighAccuracyPlay(track, accuracyPct = 90) {
      if (!track) return;
      const id = String(track.id || track.communityChartId || '');
      if (id) this.highAccuracyPlays.add(id);
      const weight = accuracyPct >= 95 ? 0.24 : 0.18;
      this._reinforceVector(track, weight, 1.15);
      if (!this.lastLikedTrack && track.title) {
        this.lastLikedTrack = {
          id: id || `play_${Date.now()}`,
          title: track.title,
          artist: track.artist || 'Artista',
          thumbnail: track.thumbnail || track.cover_url || './app_logo.png'
        };
      }
      this.saveToStorage(true);
    }

    setDial(dialName, value) {
      if (!(dialName in this.dials)) return;
      this.dials[dialName] = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
      if (dialName in this.dontCare) {
        this.dontCare[dialName] = false;
      }
      this.saveToStorage(true);
    }

    setDontCare(dimKey, isDontCare) {
      if (!(dimKey in this.dontCare)) return;
      this.dontCare[dimKey] = Boolean(isDontCare);
      this.saveToStorage(true);
    }
  }

  const CLIENT_CUSTOM_SYNCED_LYRICS_DB = [
    {
      videoId: 'kwG8PIdLUlM',
      keys: ['soldaditofarlo', 'soldaditofarlopero', 'perreosanxesoldaditofarlo', 'perreosanxesoldaditofarlopero', 'jcsesoldaditofarlo', 'jcsesoldaditofarlopero'],
      trackName: 'Soldadito Farlo',
      artistName: 'Perreo Sanxe',
      duration: 96,
      syncedLyrics: `[00:28.20] Él camina acelerado que el camello nunca espera
[00:35.20] El billete dobladito con cuidado en la cartera
[00:42.20] Luego pilla un par de gramos porque esta noche hay juerga
[00:48.80] Él también quiso ser niño pero le pilló la juerga
[00:55.60] Soldadito farlopero conociste a una sirena
[01:02.44] De esas que suenan en la calle cuando la policía llega
[01:09.48] Escogiste la más cara y la menos buena
[01:16.32] Sin saber cómo ha venido te ha llevado la madera`
    },
    {
      videoId: 'F8oXB7zLwxk',
      keys: ['adiosatubarrio', 'perreosanxeadiosatubarrio', 'adiosatubarriomanofirme'],
      trackName: 'Adiós a tu barrio [MANO FIRME]',
      artistName: 'Perreo Sanxe',
      duration: 212,
      syncedLyrics: `[00:00.50] (Introducción instrumental — Adiós a tu barrio)
[00:13.80] En la tierra hay un gran motor
[00:19.80] Y la gasolina es la inmigración
[00:27.50] Normalmente gana quien da más
[00:34.00] Como dicen en la agenda de Klaus Schwab
[00:41.50] Me olvidaré de pagarte la pensión si el morenito necesita ayuda
[00:48.50] Hoy voy a darle a un cuarto de millón par de motivos para una aventura
[00:55.50] Te quejas pero tú sabes
[00:59.00] Que lo han pagao tus impuestos
[01:02.20] Me la pela si te cabreas, yo estoy viviendo como Dios
[01:09.20] Ha sido la ultraderecha la que ha jodido la nación
[01:16.20] Hacemos negocios con armas, voy a cambiarme de avión
[01:23.00] Y somos como la Yolanda, no soy la casta, soy mejor
[01:29.80] Un decreto de ley, por favor, para el retrasado de Puigdemont
[01:36.80] Mira, se desangra y adiós a tu barrio
[01:46.50] Hoy los menas, como La Razón
[01:52.80] Saben quién da la puta subvención
[02:00.20] Solo piensa, podría ser peor
[02:06.80] Tú analiza que tu rey es el Borbón
[02:14.20] Me olvidaré de prestar declaración porque tú sabes que todo me suda
[02:21.20] Hoy voy a darle a tu hija la menor par de motivos para una clausura
[02:28.20] Yo solo traigo animales
[02:31.80] Vosotros cargáis el muerto
[02:34.80] Me la pela si te cabreas, yo estoy viviendo como Dios
[02:41.80] Ha sido la ultraderecha la que ha jodido la nación
[02:48.80] Hacemos negocios con armas, voy a cambiarme de avión
[02:55.60] Y somos como la Yolanda, no soy la casta, soy mejor
[03:02.50] Un decreto de ley, por favor, para el retrasado de Puigdemont
[03:09.50] Mira, España se desangra y adiós a tu barrio
[03:16.20] Y tu influencer ya se ha comprado el nuevo coche y una casa
[03:19.80] Y tú con cuarenta y pico compartes piso
[03:21.80] Mejor pedirme una pensión y tú sacándote la ESO pa mil y poco, sí, eso, vaya chiste
[03:25.20] Y ahora te digo que vivo como un señor y tú dejándote el riñón y por favor llórame en Twitter
[03:28.80] Que te crees un templario, to el día en tu cuarto llorando`
    },
    {
      videoId: 'l3zCFXb4xSg',
      keys: ['quiensoy', 'quiensoymanofirme', 'perreosanxequiensoy'],
      trackName: '¿QUIÉN SOY? [MANO FIRME]',
      artistName: 'Perreo Sanxe ft. Big-Laska',
      duration: 192,
      syncedLyrics: `[00:01.00] Yo, yo, yo... Dime lo que tienes, eh, que me lo quedo
[00:11.00] Tengo tratos con Marruecos muy tensos
[00:14.20] Subo impuestos, traigo negros
[00:17.20] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?
[00:22.80] Tengo tratos con Marruecos muy tensos
[00:26.00] Subo impuestos, traigo negros
[00:29.00] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?
[00:34.50] Noticias reales sin atrezo, todos presos
[00:38.20] Mi mandato sobre huesos
[00:40.50] Soy el hombre perfecto, no tengo ni un fracaso
[00:43.50] Si me echo pa la calle las charos me tiran besos
[00:46.50] Easy, haciendo negocios con la crisis
[00:49.50] Y si fuese uno más dentro del ISIS
[00:52.50] Vuelo y bebo whisky, putas, coca y business
[00:55.50] Tú buscas mi frisbee como un pekinés
[00:58.50] Esclavo de mi amado, pero me llaman vendido
[01:01.50] Si hablo con abogados, estáis bien jodidos
[01:04.50] Veo sobres que vuelan de arriba a abajo de amigos cercanos
[01:07.80] Huelen blanco y cuentan fajos, to cocido
[01:10.50] Callo pero no otorgo, si hablo sube el pan
[01:13.50] All the guys dicen "oh fuck", con Marlaska dan
[01:16.50] Alquitrán y fango
[01:18.50] Noches enteras eliminando pruebas que pudieran hablar, porque
[01:22.20] Tengo tratos con Marruecos muy tensos
[01:25.20] Subo impuestos, traigo negros
[01:28.20] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?
[01:33.80] Tengo tratos con Marruecos muy tensos
[01:37.00] Subo impuestos, traigo negros
[01:40.00] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?
[01:45.80] Soy el capo en las sombras, barro bajo la alfombra
[01:48.80] Aquí a Big-Laska tu vasca cachonda
[01:51.80] Luz en rotondas y lanchas de ronda
[01:54.80] Muevo en Ferraris y piso en Honda
[01:57.80] Llevo un estilo que es la bomba, por mis cojones mantengo esta vida loca
[02:01.50] Ahora muevo millones porque a mí me toca
[02:04.20] Siempre entran toneladas de hachís y coca
[02:07.00] Vergüenza poca, hechos reales y tú eres un bocas
[02:09.80] Controlo medios e intercambios en mis puntos
[02:12.80] Soy el que arregla las cosas cuando se ponen chulos
[02:15.80] Y si te hablara de ciertos asuntos
[02:18.80] Soy un cabrón, un tiburón del Estado profundo
[02:21.80] Son mis mansiones las que veo en mi postal
[02:24.80] Recortando la lana de camino al Escorial
[02:27.80] Me da igual, Guardia Civil o Nacional, subnormal
[02:30.80] Porque yo soy la ley, porque tú no eres na, por eso
[02:33.50] Tengo tratos con Marruecos muy tensos
[02:36.50] Subo impuestos, traigo negros
[02:39.50] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?
[02:45.20] Tengo tratos con Marruecos muy tensos
[02:48.20] Subo impuestos, traigo negros
[02:51.20] ¿Quién soy? (Pedro) ¿Quién soy? (Pedro) ¿Quién soy?`
    },
    {
      videoId: 'IYoKjx_sR3c',
      keys: ['politika', 'politikamanofirme', 'perreosanxepolitika', 'asieslapolitica'],
      trackName: 'Polítika [MANO FIRME]',
      artistName: 'Perreo Sanxe',
      duration: 132,
      syncedLyrics: `[00:00.50] (Introducción de guitarra punk-rock — Polítika)
[00:18.80] Ni soy tonto ni soy nuevo, soy muy guapo y con dinero
[00:22.20] Hago todo lo que debo para ganar puntos
[00:25.20] Cada vez me importáis menos, españoles sois veneno
[00:28.50] Soy un moro de Pozuelo un poco más chungo
[00:31.50] Miento a mi alternativa, jodo vidas, subo el IVA
[00:36.20] Así es la política
[00:39.20] Mientras pagues yo te quiero, no te pases, no eres negro
[00:42.50] O te mando al agujero con tos tus difuntos
[00:45.50] Se gobierna con el miedo, me lo dijo Zapatero
[00:48.80] Y me paso por los huevos todos tus insultos
[00:51.80] Miento a mi alternativa, jodo vidas, subo el IVA
[00:56.50] Así es la política
[00:59.20] La mitad de lo que ganas, primo, me lo he metido
[01:04.20] En medio de un fiestón, qué colocón
[01:07.20] Koldo se ha venido y se ha traído un kilo o dos
[01:12.00] La mitad de lo que ganas, primo, me lo he metido
[01:17.00] En medio de un fiestón, qué colocón
[01:20.00] Koldo se ha venido y se ha traído un kilo o dos
[01:38.00] Mi país está en la ruina y yo gozándome la vida
[01:43.00] Así es la política
[01:45.80] La mitad de lo que ganas, primo, es pa mi equipo
[01:50.50] Y el tonto de Feijóo y tu pensión la he malvertido
[01:55.50] Y se ha perdido en mi asesor
[01:58.50] La mitad aún no ha entendido, solo divido
[02:03.50] Al pueblo español, fue mi mentor quien me lo dijo`
    },
    {
      videoId: 'jMgOWiuVQ0s',
      keys: ['mascarillas', 'mascarillasmanofirme', 'perreosanxemascarillas'],
      trackName: 'Mascarillas [MANO FIRME]',
      artistName: 'Perreo Sanxe',
      duration: 147,
      syncedLyrics: `[00:00.50] (Introducción de guitarra — Mascarillas)
[00:05.50] Estoy cansado, vaya donde vaya está siempre petao de gente
[00:09.20] Voy conspirando, voy a bajarme a estos putos tontos de veinte en veinte
[00:13.20] Acojonados, todos juntitos en casa presos, bien obedientes
[00:17.20] Son demasiados, hay que acabar con todos dice el sapo de mi mente
[00:21.20] Alucinando de que me tiren tanto fango y claro que mienten
[00:25.20] Me suda el rabo, me siento un puto rockstar pudiendo ser presidente
[00:29.20] Vas a entrar al restaurante con mascarilla, no vas a ver a tu familiar
[00:34.20] Y todos mejor calladitos, así que ponte bien el bozal
[00:38.20] Tengo comprada a la policía y vas a saber lo que es libertad
[00:42.20] Pero a ver, mírame, ¿tú eres tonto o no ves las noticias? Vacúnate ya
[00:48.50] Estoy muy harto, que todo está en pelis, pillo si os toca comprar
[00:52.50] De cuatro en cuatro, no quiero veros juntos nunca ni aunque sea Navidad
[00:56.50] Y lo he cerrado, te pongo aforo limitado y multas pa rematar
[01:00.50] Y mucho cuidado o te reforma la casa la Policía Nacional
[01:04.50] Vas a entrar al restaurante con mascarilla, no vas a ver a tu familiar
[01:09.50] Y todos mejor calladitos, así que ponte bien el bozal
[01:13.50] Tengo comprada a la policía y vas a saber lo que es libertad
[01:17.50] Pero a ver, mírame, ¿tú eres tonto o no ves las noticias? Vacúnate ya
[01:36.20] Te has acercao al Lidl pero a ti te corresponde el Mercadona
[01:40.20] Y como salgas de tu pueblo te llevas una receta de recuerdo
[01:44.50] Vas a entrar al restaurante con mascarilla, no vas a ver a tu familiar
[01:49.50] Estoy cansado de ser un don nadie, trátame de Su Majestad
[01:53.50] La gente muerta no contamina, por eso esto es un deber moral
[01:57.50] Pero a ver, ¿tú eres tonto o qué? Es por la culpa del cambio, quiero más
[02:01.50] Quiero más mascarillas, yo me merezco vida de zar
[02:05.50] Estoy cansado de pagar pensiones, así que porfa muérete ya
[02:09.50] Me alegra tanto que defiendan vidas de gente que no entiende de na
[02:13.50] Pero a ver, mírame y coge sitio que eres bienvenido a la mafia estatal`
    },
    {
      videoId: 'a4YfyblzE7g',
      keys: ['mienteme', 'donfrijolmienteme', 'donfrijolftperreosanxemienteme', 'perreosanxemienteme'],
      trackName: 'Don Frijol ft. Perreo Sanxe - MIÉNTEME',
      artistName: 'Ultimoscruzados',
      duration: 206,
      syncedLyrics: `[00:01.00] Me viste robando, yo lo sé, te descubrí
[00:05.50] Pedro, miénteme, dime que tú cuentas conmigo
[00:11.00] Tú dime y te pongo votos del PP
[00:15.50] Y tú dices que eres mi amigo, mi amigo
[00:20.50] Pedro, miénteme, dime que tú cuentas conmigo
[00:26.00] Tú dime y te pongo votos del PP
[00:30.50] Y tú dices que eres mi amigo, mi amigo
[00:35.50] ¿Quién dijo amigos? Si sabes que yo soy más de separatistas
[00:40.50] También de terroristas, pero contigo
[00:45.00] Aunque tú eres mi putita favorita y sé que necesitas
[00:50.00] Y si a Bego la imputaran, tan, tan, tan
[00:54.50] Sabes que no digo nada, pa' ti na', na', na'
[00:59.00] Estoy un poco celoso de tu orangután
[01:03.50] Porque cuando estáis solitos mucho mua, mua, mua
[01:08.50] Y si a Bego la imputaran, tan, tan, tan
[01:13.00] Tengo comprados los medios de mi na', na', na'
[01:17.50] Y si por si acaso luego quisieras pactar
[01:22.00] Te voy a llevar primero para vacunar
[01:26.50] Pedro, Pedro, Pedro, mua, Pedro, no está bien
[01:31.50] Eres un cabrón retorcido
[01:35.50] Dime que esta noche yo soy tu Leire
[01:40.00] Y mañana me haces el lío, el lío
[01:45.00] Pedro, miénteme, dime que tú cuentas conmigo
[01:50.50] Tú dime y te pongo votos del PP
[01:55.00] Y mañana te hago un cocido, cocido
[02:00.00] Qué importa, si me ganas en las urnas qué importa
[02:05.00] Tú y yo sabemos quién por detrás lo corta
[02:09.50] Tú y yo estamos solo aquí de momento, qué nos importa
[02:15.00] Si te gano en las urnas qué importa
[02:19.50] Tú y yo sabemos quién por detrás lo corta
[02:24.00] Tú y yo estamos solo aquí de momento, qué nos importa, Pedro
[02:32.00] Miénteme, me tienes para el sillón`
    },
    {
      videoId: 'RYYnXrTBFq4',
      keys: ['elsecretodelasayudas', 'perreosanxeelsecretodelasayudas'],
      trackName: 'Perreo Sanxe - El secreto de las ayudas',
      artistName: 'Ultimoscruzados',
      duration: 236,
      syncedLyrics: `[00:18.50] Mira, mira cómo dice
[00:20.50] Se firmaron sin quererlo los papeles que pediste para Air Europa
[00:26.50] Donde estaba el pasaporte, las paguitas y el acceso pa'l hotel
[00:32.50] Y ahora estamos camino de Venezuela disfrutando toditos que pocos quedan
[00:39.00] Ahora tengo que ir a José pa' cogerle porque Óscar vino ayer
[00:45.00] Y necesito una ayudita con impuestos, subvenciono a Mediaset
[00:51.50] Y el Broncano es gilipollas y os cuesta más de un millón al mes
[00:57.50] Camino de la frontera disfrutando toditos la vida buena
[01:04.00] Cómo no voy a mojarme si en Valencia nunca para de llover
[01:10.00] Y si esto pasa otra vez
[01:14.00] Y si seguimos con el plan establecido
[01:18.50] Os aseguro que lo vais a disfrutar
[01:22.50] Probablemente encontremos enemigos
[01:27.00] Pero nos sobran maletines en Ferraz
[01:42.00] Si quieres ahogarte en el Turia, madre mía, agárrate
[01:48.50] Y las puertas de esa presa no se abren si no lo hago yo querer
[01:55.00] Y mira cómo llegan camino de la frontera, pobrecitos cansados con la patera
[02:02.00] Cómo no voy a acogerlos y pagarles y meterles a un hotel
[02:08.00] Y si se llama Mohamed
[02:12.00] Improvisemos un guion definitivo
[02:16.50] No tengamos más remedio que aprobar
[02:21.00] Porque soy hijo de Estrellas, el elegido
[02:25.50] Para que España no se vuelva a levantar
[02:30.00] Y suena bien, parece que les gusta a los judíos
[02:34.50] Solo tenemos que vender mediocridad
[02:39.00] Hace ya tiempo que no estamos divididos
[02:43.50] Porque las Charos han salido a pregonar
[02:56.00] Es que se ve que eres un deficiente y que tu culo pertenece al presidente
[03:06.00] Y hemos sobrevivido al precio del poder
[03:12.50] Y es que andábamos siempre al filo, pero el Covid salió bien
[03:19.00] La pandemia y el control del miedo, tu vida a plazos, siempre al sendero
[03:25.50] Llena de mojas hasta Teruel, rezando danbi, danbi, dan
[03:32.00] De tres en tres a todo el mundo entero, pienso imponerme con jueces o por mis huevos
[03:38.50] Ya me dices tú tu número de Visa, que por ahí llegan los Sopranos socialistas
[03:45.00] Nadie sube el camino sin suerte, que los judíos son los que detrás invierten
[03:51.50] Existe un sendero oscuro y vacío, así que abróchate amigo que hay curvas que tomar
[03:58.00] Siempre será mejor esconderte, que el socialismo os va quedando ya de muerte
[04:04.50] Guarda mucho dinero en el maletero, no me hagas esperar`
    },
    {
      videoId: 'QGR1FMta87c',
      keys: ['impuestos', 'perreosanxeimpuestos'],
      trackName: 'Perreo Sanxe - Impuestos',
      artistName: 'Ultimoscruzados',
      duration: 143,
      syncedLyrics: `[00:05.00] No entiendo por qué has salido a la calle tú tan fresco
[00:10.50] Y dime por qué, si nos hemos quedado con tu sueldo
[00:16.00] Y ahora hay impuestos que pagar
[00:20.50] Pa' poner las calles y de mientras vamos a estafar con la Seguridad Social
[00:28.00] Ya lo bueno y lo que importa son impuestos
[00:32.50] Y eso es lo que quiero, impuestos
[00:36.50] Que todas las mañanas os cobren impuestos
[00:41.00] Y sea por la tarde y siga habiendo impuestos
[00:45.50] Y sea por la noche y os pongan impuestos pa' cenar
[00:51.00] Y dime por qué cuando veo a Broncano estoy revuelto
[00:56.00] Y cógete un tren, que llegas andando o ardiendo
[01:01.50] Tienes que empezar por entender
[01:06.00] Quién te cuenta cuentos y de mientras tienes que pagar y ya no da para alquiler
[01:13.50] Hay mucho homosexual que paga impuestos
[01:18.00] Y eso es lo que quiero, impuestos
[01:22.00] Que todas las mañanas os cobren impuestos
[01:26.50] Y sea por la tarde y siga habiendo impuestos
[01:31.00] Y sea por la noche y os pongan impuestos pa' cenar
[01:52.00] Y eso es lo que quiero, impuestos
[01:56.50] Que todas las mañanas os cobren impuestos
[02:01.00] Y sea por la tarde y siga habiendo impuestos
[02:05.50] Y sea por la noche y os pongan impuestos pa' cenar
[02:11.00] Y párate a ver que yo no voy a irme del Congreso
[02:16.50] Que yo y mi mujer nos vamos en caja o igual presos`
    },
    {
      videoId: 'XL4GeI4K1Xs',
      keys: ['jodertebienlavida', 'perreosanxejodertebienlavida'],
      trackName: 'Perreo Sanxe - Joderte bien la vida',
      artistName: 'Ultimoscruzados',
      duration: 204,
      syncedLyrics: `[00:06.00] Huele a aire de Venezuela, he tomado todo el control
[00:15.00] Nuevo impuesto para carreteras y otro más para educación
[00:24.00] Y es que no habrá querella que a mí me haga temblar
[00:33.00] Porque está todo planeado, esto acaba de empezar
[00:41.50] Voy a joderte bien la vida y lo tapa el Grupo Prisa
[00:46.50] Tú procura estar contento y siempre con una sonrisa
[00:51.50] Tus complejos inferiores por no decir los colores
[00:56.50] Y te callas ante la ruina de todos los españoles
[01:02.50] Ay, si es que no tenéis cojones, ay
[01:10.00] Y es que el Uno a mí me llaman cuando escribo en WhatsApp Web
[01:19.00] Me cago en Víctor de Aldama, solo se le ocurre a él
[01:28.00] Y este año le pido al cielo otro Covid por favor
[01:37.00] Nos hace falta dinero, está cara la invasión
[01:45.50] Voy a joderte bien la vida y lo tapa el Grupo Prisa
[01:50.50] Tú procura estar contento y siempre con una sonrisa
[01:55.50] Tus complejos inferiores por no decir los colores
[02:00.50] Y te callas ante la ruina de todos los españoles
[02:06.50] Ay, si es que no tenéis cojones, ay
[02:12.00] Y no des lecciones, viejo resentido, tienes tres casas y has vendido una de ellas por tres millones
[02:21.00] Tonto los cojones, dices que toda su generación tiene Netflix, también el Amazon, venga no te jode
[02:30.00] Y es que son unos pobres busca-vidas, siempre con una sonrisa
[02:36.00] Si ellos no pagan impuestos, viejo, te va a dar la risa
[02:41.00] No les damos soluciones, solo tocáis los cojones
[02:46.00] Y te callas ante la ruina de todos los españoles
[02:52.00] Ay, de jóvenes españoles, ay
[02:57.00] Y es que España ya es de pobres, solo hay cuatro vividores
[03:02.00] El sistema está montado pa' que no cambie aunque votes
[03:07.00] Siempre son los españoles aunque el Turia te ahogue
[03:12.00] No vas a ver ni pasta porque está con los morones
[03:17.00] Aunque el Turia te ahogue, te jodes, te jodes`
    },
    {
      videoId: 'mmELyTiDEAw',
      keys: ['empresas', 'empresasmanofirme', 'perreosanxeempresas', 'perreosanxeftdonjoseempresas'],
      trackName: 'Perreo Sanxe ft. DON JOSÉ - EMPRESAS [MANO FIRME]',
      artistName: 'Ultimoscruzados',
      duration: 215.5,
      syncedLyrics: `[00:10.87] Sigo buscando y voy con prisa con mi gente a un lugar
[00:14.42] Una llamada de alguien que me pueda colocar
[00:18.13] Una aventura como los kayaks de Senegal
[00:25.24] Cambiar tu no me creo nada por traer mi verdad
[00:29.14] Si veo disidencia vas directo al gulag
[00:32.51] Recuerda tú no eres nada tonto y nadie me puede parar
[00:39.96] Sentirme como una mochila y con los trenes explotar
[00:43.98] Me cuelgo de tu sueldo como el bigote de Aznar
[00:47.14] Mira qué bien ponen el culo, es digno de admirar
[00:50.86] Te doy una paga si lloras
[00:53.55] Quiero volver a hablar, mis empresas facturan
[00:59.73] La vida es fenomenal, tengo tres alta gama
[01:07.08] Y las Charos son mis putas fans
[01:18.16] Paro y fango, no hay paro, España sigue genial
[01:21.77] Hago negocios con Petróleos y me apoya Sumar
[01:25.50] Mira qué musical, soy mejor que Abascal
[01:32.77] Sigo flipando cómo aguantan y su afán de tragar
[01:36.34] Últimamente veo mucho mi cara en Telegram
[01:40.11] A veces pienso que una ardilla anda detrás
[01:47.17] Ser algún socialista no es que sea un ser social
[01:51.25] Me siento como Sheldon pero un poco más letal
[01:54.52] Mira qué culebrón, como cine, me están poniendo mal
[01:58.21] España ya es Gomorra
[02:00.86] Quiero volver a hablar, mis empresas facturan
[02:06.98] La vida es fenomenal, tengo tres alta gama y las Charos
[02:17.29] Quiero volver a hablar, mis empresas facturan
[02:23.28] La vida es fenomenal, tengo tres alta gama
[02:30.83] Y las Charos son mis putas fans
[02:38.11] Sigo buscando un presidente como el gran Nicolás
[02:41.82] Donde los sueños de las ratas se hacen realidad
[02:45.58] Un país rico como este para expoliar
[02:50.61] Empresas que reventar y vidas que destrozar
[02:57.95] Tú los ves, nos aclaman, está claro
[03:04.65] Quiero volver a gastar en empresas que facturan
[03:10.63] Dales Netflix y un sofá, no saldrán de su casa
[03:18.04] Está claro que he ganado ya`
    },
    {
      videoId: 'kU-Z94uTPuo',
      keys: ['porlabocamuereelrey', 'porlabocamuereelreymanofirme', 'perreosanxeporlabocamuereelrey'],
      trackName: 'Perreo Sanxe - Por la boca muere el rey [MANO FIRME]',
      artistName: 'Ultimoscruzados',
      duration: 264.4,
      syncedLyrics: `[00:12.80] Llega Air Europa sin vales y todo ya está dentro
[00:19.70] Y ahora a ver quién los pare, huele mal desde hace tiempo
[00:25.80] Yo estoy de puta madre, están conmigo
[00:31.80] Sabes, podrías alegrarte un poquito más por lo que decido
[00:38.80] Sabes que robaré, está escrito, ese es mi destino
[00:44.80] Sabes que quiero más, no sé cómo pagar a tantos amigos
[00:51.80] Y votar hace ya tiempo que perdió el sentido
[01:04.70] No eres nadie ni el Rey pa' decirme qué es la ley
[01:10.80] Con mi puta locura llega la censura por todo Internet
[01:16.80] Alguien dijo en una red que Begoña tiene nuez
[01:23.70] Y yo lo estoy sufriendo, yo lo estoy sufriendo otra vez
[01:43.70] Dime por qué preguntas si me sudas los huevos
[01:49.80] Y en la declaración le añado a la juez: mira qué talento
[01:56.20] No puedes engañarme, soy el que controla
[02:02.90] Quiero a negros y rojos y hacer de esto un Ciudad Angola
[02:08.90] Sabes que robaré, está escrito, ese es mi destino
[02:15.20] Sabes que quiero más, no sé cómo pagar a tantos amigos
[02:22.50] Y votar hace ya tiempo que perdió el sentido
[02:35.10] Y si te digo que esto ha sido Franco, te la he metido hasta el ombligo
[02:41.50] Porque yo digo qué es fango, porque pago todo lo que digo
[02:47.80] Me he dado cuenta cada vez que canto, hablo de temas que tengo prohibidos
[02:54.00] Zapatero es un masón de alto rango que ha conspirado pa' acabar con todo
[03:00.80] Hay una guerra que empezó hace rato, elige un bando, no seas un tibio
[03:06.80] Por lo que queda del hombre blanco voy a ofreceros como sacrificio`
    },
    {
      videoId: '8i2peB3MEpA',
      keys: ['porculpadevo', 'porculpadevox', 'perreosanxeporculpadevox'],
      trackName: 'Perreo Sanxe - Por culpa de Vox',
      artistName: 'Ultimoscruzados',
      duration: 224.1,
      syncedLyrics: `[00:11.50] Como Nico y Chávez en Venezuela
[00:17.00] Veo caer la nieve en la mesa
[00:22.50] Una nación que llevo a la ruina directa
[00:32.00] Como Nico y Chávez en Venezuela
[00:37.50] Soy el infierno hecho carne en la tierra
[00:43.00] Un Christian Grey sin patria y mi cara por bandera
[00:53.00] Será Garzón o Marlaska los que tapen toda la inmigración
[01:02.50] Será el poder de ser quien soy
[01:08.00] Pero esta mierda es por culpa de Vox
[01:19.00] Como Nico y Chávez en Venezuela
[01:24.50] Soy Lamborghini contra tu bicicleta
[01:30.00] Es un misterio el conservar aún la cabeza
[01:40.00] Como Nico y Chávez en Venezuela
[01:45.50] Vamos mi niño a morirnos de ELA
[01:51.00] Pero lo parte La 1, la nueva revuelta
[02:01.00] No es Feijóo, yo soy mejor, te subo cinco pavos la pensión
[02:10.50] Será gracias al Baby Boom
[02:16.00] Pero esta mierda es por culpa de Vox
[02:23.00] Soy la verdad, soy el control, yo me río en tu cara desde mi mansión
[02:32.50] Es noche de cena con el masón
[02:38.00] Pero esta mierda es por culpa de Vox
[03:03.00] En mi sillón cuento el millón y tú con frío en la manifestación
[03:12.50] Será la manipulación, pero esta noche os mataría a tos
[03:22.00] Y es la verdad, eres español y España trajo el mensaje de Dios
[03:31.50] Por eso odiamos a esta nación, pero esta mierda es por culpa de Vox`
    },
    {
      videoId: 'YeWmWUjIZKg',
      keys: ['socialismo', 'socialismomanofirme', 'perreosanxesocialismo'],
      trackName: 'Perreo Sanxe - SOCIALISMO [MANO FIRME]',
      artistName: 'Ultimoscruzados',
      duration: 241.4,
      syncedLyrics: `[00:02.50] ¿Hola? ¿Pedro? Hola José, cuéntame, ya sé cómo podemos hacerlo
[00:08.70] Tengo un plan. Soy todo oídos
[00:18.70] José me llamó porque había una forma para vaciar todas las arcas españolas
[00:27.00] Porque él también lo vio de junto al señor Chávez: el dinero se acabó, ahora viviréis del aire
[00:35.50] Me preguntan que dónde estará, si en Singapur o en Suiza o en las Islas Caimán
[00:44.00] Begoña Gómez es mi mujer, trabajaba en un burdel, su padre tiene saunas repartidas por el centro
[00:52.50] A los autónomos y pymes me los pongo a cuatro, una ardilla rebelde que se me ha descontrolado
[01:01.00] Soy el señor de la corrupción y gracias a tus impuestos tienes educación
[01:09.50] Oh, es socialismo, cinco cosas que dejamos sin tocar
[01:18.00] Oh, es socialismo, por encima de todas las cosas
[01:30.50] Ábalos cayó y yo sigo en el poder, me cargué muchos trabajos y aún me tratan bien
[01:39.00] No pido ni disculpas por lo que os he inoculado, cuando salgo a la calle soy el sueño de las Charos
[01:47.50] Le di a un rato un familiar el honor de ver a España sometida al Islam
[01:56.00] Oh, es socialismo, tus impuestos nos financian la coca
[02:04.50] Oh, es socialismo, pero mira qué progre Barcelona
[02:13.00] Es socialismo
[02:27.50] Triste en Argentina y su historia, y Hugo se sacó toda la polla
[02:37.00] Felices sus hijos y tras Nico en su país no queda ni el sol
[02:46.00] Oh, es socialismo, la fiesta me la pagan tus horas
[02:54.50] Todos somos los mismos, en el curro comemos gambas rojas
[03:03.00] Oh, es socialismo, el dinero antes que las personas
[03:11.50] Oh, es socialismo, debes saber si te lloran, es socialismo`
    },
    {
      videoId: '7J0xFQqAMHI',
      keys: ['estrelladelislam', 'estrelladelislammanofirme', 'perreosanxeestrelladelislam'],
      trackName: 'Perreo Sanxe - Estrella del Islam [MANO FIRME]',
      artistName: 'Ultimoscruzados',
      duration: 148,
      syncedLyrics: `[00:12.50] He creado un socio marroquí que a veces hace chantaje con lo de mi mujer
[00:19.00] Está donde la luz que dicen que hay, donde termina el Estrecho y empieza el mar
[00:25.50] Donde no tienes derechos ni libertad, donde te cortan la mano si robas pan
[00:32.00] He creado un socio marroquí, yo siempre le hablo bonito por si está escuchando mi iPhone
[00:39.00] Con el Mossad te lleno todo de menas y vienen más
[00:44.00] A veces tengo que hacer como que fue un error, a veces tengo que huir porque no puedo más
[00:50.00] Mi estrella del Islam, mi dulce Mohamed, te entregaría mi vida y mi país
[00:57.00] Mi estrella del Islam, mi bombón de licor, porque estar lejos me roba el corazón
[01:04.00] Dime quién vendrá a enseñar el Corán, porque en España ya no quedan hombres
[01:12.00] No puedo más, no puedo estar así Mohamed, entiéndeme, esta tensión me está matando
[01:23.50] Donde no tienes derechos ni libertad, donde termina el Estrecho de Gibraltar
[01:30.50] Mi estrella del Islam, mi estrella del Islam, mi dulce Mohamed, te entregaría mi vida y mi país
[01:38.50] Mi estrella del Islam, mi bombón de licor, porque estar lejos me roba el corazón
[01:45.50] Dime quién vendrá a enseñar el Corán, porque en España ya no quedan hombres
[01:52.50] Y ahora de verdad, ¿cuándo despertaréis? Si temes por tu vida en tu país
[01:59.50] ¿No ves que nos da igual que eres español? Y si han violado a tu hija la menor
[02:06.50] Y tú estás en un mejor lugar y tú ahora sientes un dolor sin nombre
[02:18.00] Quiero irme con él`
    },
    {
      videoId: 'hUxt4QhapJc',
      keys: ['contigoahorasiquierogobernar', 'lostanpanchos', 'losmorancoscontigoahorasiquierogobernar'],
      trackName: '"CONTIGO AHORA SÍ QUIERO GOBERNAR" - LOS TAN PANCHOS / Los Morancos (Parodia)',
      artistName: 'Los Morancos',
      duration: 158,
      syncedLyrics: `[00:02.00] Con todos ustedes, Pedro Sánchez y Pablo Iglesias: Los Panchos... perdón, Los Tan Panchos
[00:10.00] Pedrito y Pablo queremos gobernar, pero parece que no entiende la gente
[00:15.50] Que nos queramos así de repente y hoy tranquilamente lo vamos a explicar
[00:21.50] En realidad no nos podemos ni ver y nos odiamos los dos profundamente
[00:27.00] Pero es que Vox ha subido de repente y forzosamente lo tengo que querer
[00:33.00] Quiero tres ministerios (Te los doy), la vicepresidencia (Te la doy)
[00:38.50] Un cuarto en la Moncloa (Te lo doy), dos kilos de langostinos de Sanlúcar
[00:44.00] Quiero tu avión privado (¿Mi avión privado?) No, no, que no, mi avión privado que no, que ahí vuelo yo
[00:52.50] ¿Que no? (Que no) Pues entonces me voy con los de Vox (No, no)
[00:57.50] Me voy con los de Vox (Que no, que no, me voy con los de Vox)
[01:02.50] Que con Coletas yo no pienso pactar, yo lo que quiero son nuevas elecciones
[01:08.00] Con cada una gano más sillones, estas peleítas me vienen genial
[01:14.00] Aunque te dije un día por televisión que si pactábamos no dormiría tranquilo
[01:19.50] Fue una bromita que hice entre amigos y con Dormidina se me pasó
[01:25.50] Yo quiero diez ministros (Toma veinte), la vicepresidencia (Más las dietas)
[01:31.00] Dos cuartos en Moncloa (Y con baño), seis kilos de langostinos (Te los pelo)
[01:36.50] Quiero tu avión privado (¿Mi avión privado?) No, no, que no, en todo caso en el privado vamos los dos
[01:44.50] ¡Ay, qué bien! Que los de izquierda nos vamos a entender
[01:49.50] No, no, el avión pa' los dos, qué ven mis ojos, el avión pa' los dos
[01:55.00] Mandan los rojos, el avión pa' los dos, ay mi Españita, el avión pa' los dos
[02:01.00] Pablo, brindemos por nuestro pacto. ¿Y con qué brindamos, Pedro? Pues con Rivera
[02:13.00] Quiero tres ministerios (Te los doy), la vicepresidencia (Te la doy)
[02:18.50] Un cuarto en la Moncloa (Te lo doy), dos kilos de langostinos de Sanlúcar`
    },
    {
      videoId: 'xo6Fhf4vOoE',
      videoIds: ['xo6Fhf4vOoE', 'VRFrDddoOZc', '5zCbMA9kU9k'],
      keys: [
        'abrahammateo12anosyrosariofloresnodudaria',
        'abrahammateoyrosariofloresnodudaria',
        'abrahammateo12anosrosariofloresnodudaria',
        'nodudariaabrahammateo'
      ],
      trackName: 'Abraham Mateo (12 años) y Rosario Flores - NO DUDARÍA',
      artistName: 'Abraham Mateo y Rosario Flores',
      duration: 308.0,
      syncedLyrics: `[00:02.00] Con esa guitarra vamos a hacer un poquito de compás
[00:10.00] El tema del inolvidable hermano de Rosario, de Antonio: No dudaría
[00:18.50] (Introducción de guitarra flamenca y palmas)
[00:42.00] Si pudiera olvidar todo aquello que fui
[00:47.00] Si pudiera borrar todo aquello que vi
[00:52.00] No dudaría, no dudaría en volver a reír
[01:02.50] Si pudiera explicar las vidas que quité
[01:07.80] Si pudiera quemar las armas que usé
[01:13.00] No dudaría, no dudaría en volver a reír
[01:23.00] Prometo ver la alegría, escarmentar de la experiencia
[01:33.50] Pero nunca, nunca más usar la violencia
[01:44.00] Prometo ver la alegría, escarmentar de la experiencia
[01:54.50] Pero nunca, nunca más usar la violencia
[02:04.50] Na-na-ra-na-na, na-na-ra-na-na-na
[02:27.50] Si pudiera sembrar los campos que arrasé
[02:32.80] Si pudiera devolver la paz que quité
[02:38.00] No dudaría, no dudaría en volver a reír
[02:48.00] Si pudiera olvidar aquel llanto que oí
[02:53.00] Si pudiera lograr apartarlo de mí
[02:58.50] No dudaría, no dudaría en volver a reír
[03:08.50] Prometo ver la alegría, escarmentar de la experiencia
[03:19.00] Pero nunca, nunca más usar la violencia
[03:29.50] Prometo ver la alegría, escarmentar de la experiencia
[03:40.00] Pero nunca, nunca más usar la violencia
[03:50.00] Na-na-ra-na-na, na-na-ra-na-na-na
[04:10.00] Na-na-ra-na-na, no dudaría en volver a reír`
    }
  ];

  // =========================================================================
  // 3B. KARAOKE LYRICS SERVICE (SISTEMA INFALIBLE DE SINCRONIZACIÓN Y SEEK)
  // =========================================================================
  class KaraokeLyricsService {
    constructor() {
      this.cache = new Map();
      this.metaCache = new Map();
      this.candidatesCache = new Map();
      this.translationCache = new Map();
      this.knownAudioDurations = new Map();
      this.knownLeadingSilenceMap = new Map();
      this.studioReferenceMap = new Map();
      this.audioWaveformProfiles = new Map();
      this.topVocalOnsetsMap = new Map();
      this.inflight = new Map();
      this.trackCalibrationState = new Map();
      this.dspEnvelopeCache = typeof WeakMap !== 'undefined' ? new WeakMap() : new Map();
      this.previewEnvCache = new Map();
      this.currentLyrics = [];
      this.currentMeta = null;
      this.currentTrack = null;
      this.currentTrackKey = '';
      this.activeLineIndex = -1;
      this.timeOffsetSec = 0;
      this.autoLeadingSilenceSec = 0;
      this._isUserManualScrolling = false;
      this._userDetachedScroll = false;
      this._userManualScrollUntil = 0;
      this._userScrollingUntil = 0;
      this._programmaticScrolling = false;
      this._programmaticScrollTimer = null;
      this._lastRenderedTrackKey = '';
      this._lastSyncAudioSec = 0;
      this._activeInterludeIdx = -1;
      this._rafId = null;
      this._clockAnchor = { rawSec: 0, perfMs: 0, trackKey: '', wasPlaying: false };
      this._scrollAnim = { rafId: null, startTop: 0, targetTop: 0, startMs: 0, durMs: 320 };
      this._domRefs = { box: null, lineEls: [], wordRefsByLine: [], interludes: [], renderedKey: '', renderedSig: '' };
      this.voiceSyncEngine = null;
      this.voiceAlignedMeta = new Map();
      this._voiceSyncStatusMap = new Map();
      this._voiceLaunchGuard = new Map();
      this._serverVoiceFallbackTimers = new Map();
      this.showTranslation = false;
      try {
        this.showTranslation = localStorage.getItem('piano_karaoke_translate') === 'true';
        // Purgar claves heredadas de versiones anteriores con offsets manuales o caché obsoleto
        localStorage.removeItem('piano_karaoke_user_offsets_v1');
        localStorage.removeItem('beatstar_whisper_aligned_v2');
        localStorage.removeItem('beatstar_sync_aligned_v4');
        localStorage.removeItem('beatstar_karaoke_voice_v5');
        localStorage.removeItem('beatstar_karaoke_voice_v6');
      } catch (_) {}
    }

    attachVoiceSyncEngine(engine) {
      this.voiceSyncEngine = engine || null;
    }

    // Compatibilidad con spotify_suite.js (Tarjetas de Compartir)
    get currentLines() {
      return this.currentLyrics;
    }

    get activeLineIdx() {
      return this.activeLineIndex;
    }

    // Compatibilidad con el modo Piano (sincronización 100% automática = offset 0)
    getUserOffsetSec() {
      return 0;
    }

    _makeKey(track) {
      const idPart = String(track?.id || '').trim().toLowerCase();
      const t = String(track?.title || '').toLowerCase().trim();
      const a = String(track?.artist || '').toLowerCase().trim();
      if (t || a) return `${t}__${a}`;
      return idPart || 'unknown';
    }

    getTargetAppLang() {
      try {
        if (typeof window.getLanguage === 'function') {
          const l = String(window.getLanguage() || 'es').toLowerCase();
          return l.startsWith('en') ? 'en' : 'es';
        }
        const saved = String(localStorage.getItem('piano_lang') || localStorage.getItem('beatstar_lang') || 'es').toLowerCase();
        return saved.startsWith('en') ? 'en' : 'es';
      } catch (_) {
        return 'es';
      }
    }

    isVoiceVerifiedFor(key, targetDurSec = 0) {
      if (!key) return false;
      const meta = this.voiceAlignedMeta.get(key);
      if (!meta || !meta.isComplete) return false;
      const lines = this.cache.get(key);
      if (!Array.isArray(lines) || lines.length < 2 || lines[0]._isPlainOnly) return false;
      if (Number(targetDurSec) > 35 && Number(meta.audioDurSec) > 35) {
        if (Math.abs(Number(meta.audioDurSec) - Number(targetDurSec)) > 3.2) return false;
      }
      return true;
    }

    setVoiceSyncStatus(key, text, state = 'idle') {
      if (!key) return;
      if (!text || state === 'idle') {
        this._voiceSyncStatusMap.delete(key);
      } else {
        this._voiceSyncStatusMap.set(key, { text: String(text), state: String(state), ts: Date.now() });
      }
      if (this.currentTrackKey === key) {
        this._syncToolbarUI();
        if (!Array.isArray(this.currentLyrics) || this.currentLyrics.length === 0) {
          const box = this._domRefs.box || document.getElementById('npKaraokeScrollBox');
          if (box && state === 'working') {
            box.innerHTML = `<div class="np-karaoke-placeholder">${escapeHtmlSafe(text || 'Escuchando y transcribiendo la voz del cantante...')}</div>`;
          } else if (box && state !== 'working') {
            box.innerHTML = `<div class="np-karaoke-placeholder">No hay letra disponible para esta pista.</div>`;
          }
        }
      }
    }

    _syncToolbarUI() {
      const btn = document.getElementById('npKaraokeTranslateBtn');
      const label = document.getElementById('npKaraokeTranslateLabel');
      const lang = this.getTargetAppLang();
      if (btn) btn.classList.toggle('active', Boolean(this.showTranslation));
      if (label) {
        label.textContent = this.showTranslation
          ? (lang === 'en' ? 'Trad. (EN)' : 'Trad. (ES)')
          : 'Traducir';
      }

      const modeBadge = document.getElementById('npKaraokeSyncModeBadge');
      if (!modeBadge) return;
      const key = this.currentTrackKey || '';
      const voiceStatus = key ? this._voiceSyncStatusMap.get(key) : null;
      const voiceMeta = key ? this.voiceAlignedMeta.get(key) : null;
      const lines = this.currentLyrics;

      if (voiceStatus && voiceStatus.state === 'working' && voiceStatus.text) {
        modeBadge.classList.remove('hidden', 'rich', 'plain');
        modeBadge.classList.add('working');
        modeBadge.textContent = voiceStatus.text;
        return;
      }

      if (!Array.isArray(lines) || lines.length === 0) {
        modeBadge.classList.add('hidden');
        modeBadge.classList.remove('rich', 'plain', 'working');
        modeBadge.textContent = '';
        return;
      }

      const meta = this.currentMeta || (key ? this.metaCache.get(key) : null);
      const isPlain = Boolean(lines[0]._isPlainOnly || meta?.isPlain || meta?.timingType === 'plain');
      const isExactSyllable = !isPlain && (Boolean(meta?.isExactSyllableFile) || this.hasExactSyllableLyrics(lines, meta));
      const timingType = isPlain ? 'plain' : String(meta?.timingType || this._detectLinesTimingType(lines));

      modeBadge.classList.remove('hidden', 'rich', 'plain', 'working');
      if (isExactSyllable) {
        modeBadge.textContent = 'Sílabas exactas';
        modeBadge.classList.add('rich');
      } else if (!isPlain && (voiceMeta?.isComplete || meta?.isVoiceSynced || (voiceStatus && voiceStatus.state === 'ready'))) {
        modeBadge.textContent = (voiceStatus && voiceStatus.state === 'ready' && voiceStatus.text)
          ? voiceStatus.text
          : 'Voz · Sílabas 10ms';
        modeBadge.classList.add('rich');
      } else if (timingType === 'plain') {
        modeBadge.textContent = 'Letra sin sincro';
        modeBadge.classList.add('plain');
      } else if (timingType === 'syllable') {
        modeBadge.textContent = 'Sílaba · Auto';
        modeBadge.classList.add('rich');
      } else if (timingType === 'word') {
        modeBadge.textContent = 'Palabra · Auto';
        modeBadge.classList.add('rich');
      } else {
        modeBadge.textContent = 'Sincro · Auto';
      }
    }

    _syncTranslateBtnUI() {
      this._syncToolbarUI();
    }

    _renderSyncControlsUI() {
      this._syncToolbarUI();
    }

    syncLineToCurrentAudio(lineIdx) {
      if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.seekToKaraokeLine === 'function') {
        return window.DiscoverHomeApp.seekToKaraokeLine(lineIdx);
      }
    }

    async toggleTranslation() {
      this.showTranslation = !this.showTranslation;
      try { localStorage.setItem('piano_karaoke_translate', this.showTranslation ? 'true' : 'false'); } catch (_) {}
      this._syncToolbarUI();
      if (this.showTranslation && this.currentTrack && this.currentLyrics.length > 0) {
        await this.ensureTranslationsForCurrent(this.currentTrack);
      }
      this._applyTranslationsToDomOrRerender();
      if (!this._userDetachedScroll && typeof dualStreamEngine !== 'undefined' && dualStreamEngine) {
        this.syncTime(dualStreamEngine.getCurrentSongTimeSec(), { forceScroll: false });
      }
    }

    _buildLinesSignature(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return '0';
      const first = String(lines[0]?.text || '').slice(0, 24);
      const mid = String(lines[Math.floor(lines.length / 2)]?.text || '').slice(0, 24);
      const last = String(lines[lines.length - 1]?.text || '').slice(0, 24);
      return `${lines.length}|${first}|${mid}|${last}`;
    }

    _cleanTranslatedLine(rawTrans, origText) {
      const cleaned = repairSpanishBrokenAccents(this._decodeXmlEntities(String(rawTrans || '')))
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return '';
      if (this._normMatch(cleaned) === this._normMatch(origText || '')) return '';
      return cleaned;
    }

    async ensureTranslationsForCurrent(track) {
      if (!track || !Array.isArray(this.currentLyrics) || this.currentLyrics.length === 0) return false;
      const trackKey = this._makeKey(track);
      const targetLang = this.getTargetAppLang();
      const linesSig = this._buildLinesSignature(this.currentLyrics);
      const tKey = `${trackKey}__${targetLang}__${linesSig}`;

      if (this.translationCache.has(tKey)) {
        const cachedArr = this.translationCache.get(tKey);
        this.currentLyrics.forEach((line, i) => {
          line.translatedText = cachedArr[i] || '';
        });
        return true;
      }

      // 1) Aprovechar traducciones nativas integradas en TTML si coinciden con el idioma de la app
      let nativeHits = 0;
      const nativeArr = this.currentLyrics.map((line) => {
        const map = line.translations;
        if (!map || typeof map !== 'object') return '';
        let raw = map[targetLang] || '';
        if (!raw) {
          const prefixKey = Object.keys(map).find(k => k.toLowerCase().startsWith(targetLang));
          if (prefixKey) raw = map[prefixKey];
        }
        const cleaned = this._cleanTranslatedLine(raw, line.text);
        if (cleaned) nativeHits++;
        return cleaned;
      });
      if (nativeHits >= Math.max(2, Math.floor(this.currentLyrics.length * 0.45))) {
        this.translationCache.set(tKey, nativeArr);
        if (this.currentTrackKey === trackKey && this._buildLinesSignature(this.currentLyrics) === linesSig) {
          this.currentLyrics.forEach((line, i) => { line.translatedText = nativeArr[i] || ''; });
        }
        return true;
      }

      const rawLines = this.currentLyrics.map(l => String(l.text || '').trim());
      let translatedArr = null;
      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';

      // 2) Endpoint del servidor (traduce por lotes y limpia líneas idénticas)
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 6000);
        const resp = await fetch(`${baseUrl}/api/v1/lyrics/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lines: rawLines, targetLang }),
          signal: ctrl.signal
        });
        clearTimeout(tid);
        if (resp.ok) {
          const data = await resp.json();
          const arr = Array.isArray(data?.translations) && data.translations.length > 0
            ? data.translations
            : (Array.isArray(data?.translatedLines) && data.translatedLines.length > 0 ? data.translatedLines : null);
          if (arr) translatedArr = arr;
        }
      } catch (_) {}

      // 3) Fallback por lotes a Google Translate GTX (evita truncamiento URL en canciones largas)
      if (!translatedArr) {
        try {
          const out = new Array(rawLines.length).fill('');
          const chunks = [];
          let curChunk = [];
          let curChars = 0;
          for (let i = 0; i < rawLines.length; i++) {
            const lineTxt = rawLines[i];
            if (curChunk.length >= 24 || (curChunk.length > 0 && curChars + lineTxt.length + 1 > 1050)) {
              chunks.push(curChunk);
              curChunk = [];
              curChars = 0;
            }
            curChunk.push({ idx: i, text: lineTxt });
            curChars += lineTxt.length + 1;
          }
          if (curChunk.length > 0) chunks.push(curChunk);

          let gotAny = false;
          for (const chunk of chunks) {
            const joined = chunk.map(c => c.text).join('\n');
            const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(joined)}`;
            const r = await fetch(gUrl);
            if (!r.ok) continue;
            const d = await r.json();
            let fullTrans = '';
            if (Array.isArray(d?.[0])) {
              for (const seg of d[0]) {
                if (seg && seg[0]) fullTrans += seg[0];
              }
            }
            if (fullTrans) {
              const splitLines = fullTrans.split('\n');
              for (let j = 0; j < chunk.length; j++) {
                const candidate = splitLines[j] !== undefined ? splitLines[j] : '';
                if (candidate.trim()) {
                  out[chunk[j].idx] = candidate;
                  gotAny = true;
                }
              }
            }
          }
          if (gotAny) translatedArr = out;
        } catch (_) {}
      }

      if (Array.isArray(translatedArr) && translatedArr.length > 0) {
        const cleanedArr = rawLines.map((orig, i) => this._cleanTranslatedLine(translatedArr[i] || '', orig));
        while (this.translationCache.size > 40) {
          const oldest = this.translationCache.keys().next().value;
          if (!oldest) break;
          this.translationCache.delete(oldest);
        }
        this.translationCache.set(tKey, cleanedArr);
        if (this.currentTrackKey === trackKey && this._buildLinesSignature(this.currentLyrics) === linesSig) {
          this.currentLyrics.forEach((line, i) => {
            line.translatedText = cleanedArr[i] || '';
          });
          return true;
        }
      }
      return false;
    }

    _cleanSearchTerm(str) {
      const rep = repairSpanishBrokenAccents(str || '');
      return rep
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/\b(official|oficial|video|music video|audio|remastered|remaster|live|hd|4k|lyrics|letra|videoclip)\b/gi, '')
        .replace(/\b(feat\.?|ft\.?|featuring)\b.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    _extractPrimaryArtist(str) {
      const cleaned = this._cleanSearchTerm(str)
        .replace(/ - Topic$/i, '')
        .replace(/VEVO$/i, '')
        .trim();
      if (!cleaned) return '';
      if (/\b(fito\s+y\s+fitipaldis|jesse\s*(?:&|y)\s*joy|andy\s*(?:&|y)\s*lucas|wisin\s*(?:&|y)\s*yandel|cali\s+y\s+el\s+dandee|chino\s*(?:&|y)\s*nacho|zion\s*(?:&|y)\s*lennox|platero\s+y\s+t[uú]|alaska\s+y\s+dinarama|alaska\s+y\s+los\s+pegamoides|mau\s+y\s+ricky|v[ií]ctor\s+y\s+leo|simon\s*(?:&|and)\s*garfunkel|hall\s*(?:&|and)\s*oates|earth\s*,\s*wind\s*(?:&|and)\s*fire|guns\s+n'?\s*roses|ac\/dc)\b/i.test(cleaned)) {
        return cleaned;
      }
      const parts = cleaned.split(/\s*(?:,|&|\/|;| x | and | y | con | feat\.? | ft\.? )\s*/i);
      return (parts[0] || cleaned).trim();
    }

    _isSoundtrackOrGenericArtist(artistStr) {
      const norm = this._normMatch(artistStr);
      if (!norm || norm.length < 2) return true;
      return /^(el rey leon|aladdin|tarzan|vaiana|moana|la sirenita|el libro de la selva|blancanieves|31 minutos|dragon ball|digimon|villancicos|glee|violetta|artista|todos|varios|bso|soundtrack|disney)$/.test(norm);
    }

    _normMatch(str) {
      return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    _formatMmSs(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(s / 60);
      const r = String(s % 60).padStart(2, '0');
      return `${m}:${r}`;
    }

    _isCreditOrMetadataLine(cleanText, timeSec = 0, track = null) {
      const s = String(cleanText || '').trim();
      if (!s) return true;
      if (/^[\s♪♫▲●•*~_\-—–.=+()\[\]{}\/\\|:]+$/.test(s)) return true;
      if (/^(?:instrumental|music|interlude|intro|outro|solo)$/i.test(s.replace(/[\[\]\(\)~*\s]/g, ''))) return true;
      if (/^(?:作[词詞曲]|编曲|編曲|制作人|製作人|监制|監製|混音|母带|母帶|出品|发行|發行|词[：:\s]|曲[：:\s]|唱[：:\s]|和[声聲]|吉他|贝斯|鼓[手:]|钢琴|鋼琴|录音|錄音|统筹|統籌)/.test(s)) {
        return true;
      }
      if (/^(?:lyrics?|words?|music|composed|arranged|produced|mixed|mastered|recorded|letra|m[uú]sica|compositor|producci[oó]n|synced|lrc|editor|by|offset|al|ar|ti|au|length)\s*(?:by|de|por)?\s*[:：\-]/i.test(s)) {
        return true;
      }
      if (/\b(?:synced by|lrc by|timed by|provided by|qq\s*music|netease)\b/i.test(s)) return true;
      if (/\bhttps?:\/\/|\bwww\.[a-z0-9.-]+\.[a-z]{2,}\b/i.test(s)) return true;

      if (timeSec < 7.0 && track && (s.includes(' - ') || s.includes(' — '))) {
        const nLine = this._normMatch(s);
        const nTitle = this._normMatch(this._cleanSearchTerm(track.title || ''));
        const nArtist = this._normMatch(this._extractPrimaryArtist(track.artist || ''));
        if (nTitle && nLine.includes(nTitle) && (!nArtist || nLine.includes(nArtist))) {
          return true;
        }
      }
      return false;
    }

    _decodeXmlEntities(str) {
      return String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, d) => {
          const code = parseInt(d, 10);
          return Number.isFinite(code) ? String.fromCharCode(code) : '';
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
          const code = parseInt(h, 16);
          return Number.isFinite(code) ? String.fromCharCode(code) : '';
        })
        .replace(/[\u200B-\u200D\uFEFF]/g, '');
    }

    _parseTtmlTimestampToSec(raw) {
      const s = String(raw || '').trim();
      if (!s) return NaN;
      if (/^\d+(?:\.\d+)?ms$/i.test(s)) return parseFloat(s) / 1000;
      if (/^\d+(?:\.\d+)?s$/i.test(s)) return parseFloat(s);
      if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
      const parts = s.split(':');
      if (parts.length === 2) {
        const m = parseFloat(parts[0]);
        const sec = parseFloat(parts[1]);
        return (Number.isFinite(m) && Number.isFinite(sec)) ? (m * 60 + sec) : NaN;
      }
      if (parts.length === 3) {
        const h = parseFloat(parts[0]);
        const m = parseFloat(parts[1]);
        const sec = parseFloat(parts[2]);
        return (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(sec)) ? (h * 3600 + m * 60 + sec) : NaN;
      }
      return NaN;
    }

    _stripBgSpansFromTtml(innerXml) {
      let str = String(innerXml || '');
      const bgOpenRe = /<span\b[^>]*\b(?:ttm:)?role\s*=\s*["']x-bg["'][^>]*>/i;
      let guard = 0;
      while (guard++ < 32) {
        const m = bgOpenRe.exec(str);
        if (!m) break;
        const start = m.index;
        let pos = start + m[0].length;
        let depth = 1;
        const tagRe = /<\/?span\b[^>]*>/gi;
        tagRe.lastIndex = pos;
        let tm;
        while ((tm = tagRe.exec(str)) !== null) {
          if (tm[0].startsWith('</')) depth--;
          else if (!tm[0].endsWith('/>')) depth++;
          if (depth === 0) {
            pos = tm.index + tm[0].length;
            break;
          }
        }
        str = str.slice(0, start) + ' ' + str.slice(pos);
      }
      return str;
    }

    _detectLinesTimingType(lines, declaredHint = '') {
      const hint = String(declaredHint || '').toLowerCase();
      if (!Array.isArray(lines) || lines.length === 0) return 'none';
      if (lines[0]._isPlainOnly) return 'plain';
      let nativeWordLines = 0;
      let intraWordSplits = 0;
      for (const l of lines) {
        if (!l || !l.hasNativeWordTiming || !Array.isArray(l.words) || l.words.length < 2) continue;
        nativeWordLines++;
        for (let i = 1; i < l.words.length; i++) {
          const prevT = String(l.words[i - 1]?.text || '');
          const curT = String(l.words[i]?.text || '');
          if (prevT && curT && !/\s$/.test(prevT) && !/^\s/.test(curT) && /[A-Za-zÀ-ÿ]/.test(prevT.slice(-1)) && /[A-Za-zÀ-ÿ]/.test(curT[0])) {
            intraWordSplits++;
          }
        }
      }
      if (nativeWordLines >= 2) {
        return (hint === 'syllable' || intraWordSplits >= 3) ? 'syllable' : 'word';
      }
      return 'line';
    }

    /**
     * Determina si las líneas ya proceden de un archivo con tiempos exactos sílaba a sílaba
     * (Enhanced LRC con etiquetas intra-palabra, TTML, NetEase YRC, LyricsPlus o chart nativo),
     * para NO aplicarles jamás la coordinación automática por voz ni sobreescribir sus tiempos.
     */
    hasExactSyllableLyrics(lines, meta = null) {
      if (!Array.isArray(lines) || lines.length < 2) return false;
      if (lines[0]?._isPlainOnly || lines[0]?._isUnalignedPlainLyrics) return false;
      const provider = String(meta?.provider || '').toLowerCase();
      if (provider.startsWith('whisper_') || meta?.isVoiceSynced) return false;

      let validLines = 0;
      let nativeTimedLines = 0;
      let distinctTimedLines = 0;
      let intraWordSplits = 0;
      let voiceSyncedLines = 0;
      let acousticGenLines = 0;

      for (let li = 0; li < lines.length; li++) {
        const l = lines[li];
        if (!l || l.isIntroCard || l.isMetadata || l.isCue) continue;
        const txt = String(l.text || '').trim();
        if (!txt || /^[\(\[♪♫]/.test(txt)) continue;
        validLines++;
        if (l._voiceSynced || l._whisperRefined) voiceSyncedLines++;
        if (l._hasAcousticGeneratedWords) acousticGenLines++;
        if (l.hasNativeWordTiming === false || l._hasAcousticGeneratedWords || l._voiceSynced || l._whisperRefined || !Array.isArray(l.words) || l.words.length < 2) {
          continue;
        }
        nativeTimedLines++;
        let distinctSteps = 0;
        for (let i = 1; i < l.words.length; i++) {
          const prevW = l.words[i - 1];
          const curW = l.words[i];
          const tPrev = Number(prevW?.timeSec);
          const tCur = Number(curW?.timeSec);
          if (Number.isFinite(tPrev) && Number.isFinite(tCur) && tCur > tPrev + 0.015) {
            distinctSteps++;
          }
          const prevT = String(prevW?.text || '');
          const curT = String(curW?.text || '');
          if (
            prevT && curT &&
            !/\s$/.test(prevT) && !/^\s/.test(curT) &&
            /[A-Za-zÀ-ÿ]/.test(prevT.slice(-1)) && /[A-Za-zÀ-ÿ]/.test(curT[0])
          ) {
            intraWordSplits++;
          }
        }
        if (distinctSteps >= 1) distinctTimedLines++;
      }

      if (validLines < 2) return false;
      if (voiceSyncedLines > 0 && nativeTimedLines === 0) return false;
      if (acousticGenLines >= Math.ceil(validLines * 0.5)) return false;

      const declaredTiming = String(meta?.timingType || '').toLowerCase();
      if (distinctTimedLines >= 2 && (intraWordSplits >= 3 || declaredTiming === 'syllable')) {
        return true;
      }
      if (provider === 'chart_native' && distinctTimedLines >= 3) {
        return true;
      }
      if (Boolean(meta?.isExactSyllableFile) && distinctTimedLines >= 2) {
        return true;
      }
      return false;
    }

    parseLrc(lrcText, options = {}) {
      const track = options.track || null;
      const rawStr = String(lrcText || '');
      const lines = rawStr.split(/\r?\n/);
      const parsed = [];
      let headerOffsetSec = 0;
      const offsetMatch = rawStr.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
      if (offsetMatch) {
        const rawMs = parseInt(offsetMatch[1], 10) || 0;
        headerOffsetSec = Math.max(-30, Math.min(30, rawMs / 1000));
      }
      let lrcDeclaredLengthSec = 0;
      const lenMatch = rawStr.match(/\[length:\s*(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\s*\]/i);
      if (lenMatch) {
        lrcDeclaredLengthSec = (parseInt(lenMatch[1], 10) || 0) * 60 + (parseInt(lenMatch[2], 10) || 0);
      }

      const parseTs = (m1, m2, m3) => {
        const min = parseInt(m1, 10) || 0;
        const sec = parseInt(m2, 10) || 0;
        const fracStr = String(m3 || '0').padEnd(3, '0').slice(0, 3);
        const ms = parseInt(fracStr, 10) || 0;
        return Math.max(0, min * 60 + sec + ms / 1000 - headerOffsetSec);
      };

      const lineTimeRe = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
      const wordTimeRe = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>/g;
      const pauseTimes = [];

      for (const rawLine of lines) {
        const trimmedRaw = rawLine.trim();
        if (!trimmedRaw || (trimmedRaw.startsWith('{') && trimmedRaw.endsWith('}'))) continue;
        const matches = [...rawLine.matchAll(lineTimeRe)];
        if (matches.length === 0) continue;
        const afterLineTags = rawLine.replace(lineTimeRe, '').trim();
        if (!afterLineTags) {
          for (const m of matches) {
            pauseTimes.push(+parseTs(m[1], m[2], m[3]).toFixed(2));
          }
          continue;
        }

        wordTimeRe.lastIndex = 0;
        const wordTagMatches = [...afterLineTags.matchAll(wordTimeRe)];
        const cleanText = repairSpanishBrokenAccents(
          this._decodeXmlEntities(afterLineTags.replace(wordTimeRe, '')).replace(/\s+/g, ' ').trim()
        );
        if (!cleanText || cleanText.includes('\ufffd') || /[\u0080-\u009f]/.test(cleanText)) continue;

        const firstLineTagSec = parseTs(matches[0][1], matches[0][2], matches[0][3]);
        let parsedWordsTemplate = null;
        let explicitLineEndSec = null;

        if (wordTagMatches.length >= 1) {
          parsedWordsTemplate = [];
          // Preservar texto anterior a la primera etiqueta <mm:ss.xx> usando el timestamp de la línea
          if (wordTagMatches[0].index > 0) {
            const leadSeg = repairSpanishBrokenAccents(this._decodeXmlEntities(afterLineTags.slice(0, wordTagMatches[0].index)));
            if (leadSeg.trim() && !leadSeg.includes('\ufffd') && !/[\u0080-\u009f]/.test(leadSeg)) {
              parsedWordsTemplate.push({
                timeSec: +firstLineTagSec.toFixed(3),
                text: leadSeg
              });
            }
          }

          for (let wi = 0; wi < wordTagMatches.length; wi++) {
            const wm = wordTagMatches[wi];
            const wTSec = parseTs(wm[1], wm[2], wm[3]);
            const tokStart = wm.index + wm[0].length;
            const tokEnd = (wi + 1 < wordTagMatches.length) ? wordTagMatches[wi + 1].index : afterLineTags.length;
            const segText = repairSpanishBrokenAccents(this._decodeXmlEntities(afterLineTags.slice(tokStart, tokEnd)));
            if (!segText.trim()) {
              // Etiqueta de cierre <mm:ss.xx> al final de la línea o tras palabra -> fija endSec exacto
              if (parsedWordsTemplate.length > 0) {
                const prevW = parsedWordsTemplate[parsedWordsTemplate.length - 1];
                if (!Number.isFinite(prevW.endSec) && wTSec > prevW.timeSec + 0.03) {
                  prevW.endSec = +wTSec.toFixed(3);
                }
                if (segText.includes(' ') && !/\s$/.test(prevW.text)) {
                  prevW.text += ' ';
                }
              }
              if (wi === wordTagMatches.length - 1 && wTSec > firstLineTagSec + 0.15) {
                explicitLineEndSec = +wTSec.toFixed(3);
              }
              continue;
            }
            if (!segText.includes('\ufffd') && !/[\u0080-\u009f]/.test(segText)) {
              parsedWordsTemplate.push({
                timeSec: +wTSec.toFixed(3),
                text: segText
              });
            }
          }

          if (parsedWordsTemplate.length >= 2) {
            parsedWordsTemplate[parsedWordsTemplate.length - 1].text = parsedWordsTemplate[parsedWordsTemplate.length - 1].text.replace(/\s+$/, '');
            for (let wi = 0; wi < parsedWordsTemplate.length; wi++) {
              const curW = parsedWordsTemplate[wi];
              if (!Number.isFinite(curW.endSec)) {
                const nxtW = parsedWordsTemplate[wi + 1];
                if (nxtW && nxtW.timeSec > curW.timeSec + 0.04) {
                  curW.endSec = +nxtW.timeSec.toFixed(3);
                } else if (explicitLineEndSec && explicitLineEndSec > curW.timeSec + 0.05) {
                  curW.endSec = explicitLineEndSec;
                }
              }
            }
          } else {
            parsedWordsTemplate = null;
          }
        }

        for (const m of matches) {
          const tSec = parseTs(m[1], m[2], m[3]);
          if (this._isCreditOrMetadataLine(cleanText, tSec, track)) continue;

          const entry = {
            timeSec: +tSec.toFixed(3),
            text: cleanText
          };
          if (parsedWordsTemplate) {
            const delta = tSec - firstLineTagSec;
            entry.words = parsedWordsTemplate.map(w => {
              const shiftedStart = Math.max(0, +(w.timeSec + delta).toFixed(3));
              const shiftedEnd = Number.isFinite(w.endSec) ? Math.max(shiftedStart + 0.06, +(w.endSec + delta).toFixed(3)) : undefined;
              return shiftedEnd !== undefined
                ? { timeSec: shiftedStart, endSec: shiftedEnd, text: w.text }
                : { timeSec: shiftedStart, text: w.text };
            });
            entry.hasNativeWordTiming = entry.words.length >= 2;
          }
          if (explicitLineEndSec !== null) {
            const delta = tSec - firstLineTagSec;
            entry._explicitEndSec = Math.max(tSec + 0.25, +(explicitLineEndSec + delta).toFixed(3));
          }
          parsed.push(entry);
        }
      }

      parsed.sort((a, b) => a.timeSec - b.timeSec);
      pauseTimes.sort((a, b) => a - b);
      const deduped = [];
      for (const item of parsed) {
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(item.timeSec - prev.timeSec) < 0.08 && item.text === prev.text) continue;
        deduped.push(item);
      }

      let pIdx = 0;
      for (let i = 0; i < deduped.length; i++) {
        const cur = deduped[i];
        const curT = cur.timeSec;
        const nextT = (i + 1 < deduped.length) ? deduped[i + 1].timeSec : (curT + 8.0);
        while (pIdx < pauseTimes.length && pauseTimes[pIdx] <= curT + 0.25) pIdx++;
        const nextPauseT = (pIdx < pauseTimes.length && pauseTimes[pIdx] < nextT) ? pauseTimes[pIdx] : nextT;
        const boundT = Math.min(nextT, nextPauseT);
        const computedEnd = Number.isFinite(cur._explicitEndSec)
          ? Math.min(boundT - 0.03, cur._explicitEndSec)
          : Math.min(curT + 6.5, boundT - 0.06);
        cur.endTimeSec = +Math.max(curT + 0.25, computedEnd).toFixed(3);
        delete cur._explicitEndSec;

        if (Array.isArray(cur.words) && cur.words.length > 0) {
          for (let wi = 0; wi < cur.words.length; wi++) {
            const w = cur.words[wi];
            if (!Number.isFinite(w.endSec) || w.endSec <= w.timeSec + 0.03) {
              const nxtW = cur.words[wi + 1];
              const fallbackE = nxtW ? nxtW.timeSec : cur.endTimeSec;
              w.endSec = +Math.max(w.timeSec + 0.06, Math.min(cur.endTimeSec, fallbackE)).toFixed(3);
            }
          }
        }
        cur._rawLrcTimeSec = cur.timeSec;
        cur._rawLrcEndTimeSec = cur.endTimeSec;
      }

      if (lrcDeclaredLengthSec > 0) {
        deduped._lrcLengthSec = lrcDeclaredLengthSec;
      }
      return deduped;
    }

    parseNeteaseYrc(yrcText, options = {}) {
      const track = options.track || null;
      const rawLines = String(yrcText || '').replace(/\r/g, '').split('\n');
      const parsed = [];

      for (const rawLine of rawLines) {
        const trimmed = rawLine.trim();
        if (!trimmed || (trimmed.startsWith('{') && trimmed.endsWith('}'))) continue;
        const hdr = trimmed.match(/^\[(\d+),(\d+)\](.*)$/);
        if (!hdr) continue;
        const lineStartMs = parseInt(hdr[1], 10);
        const lineDurMs = parseInt(hdr[2], 10);
        const body = hdr[3] || '';
        if (!Number.isFinite(lineStartMs) || !body) continue;

        const tokRe = /\((\d+),(\d+),(\d+)\)([^(]*)/g;
        const rawWords = [];
        let m;
        while ((m = tokRe.exec(body)) !== null) {
          const wStartRaw = parseInt(m[1], 10);
          const wDurMs = Math.max(40, parseInt(m[2], 10) || 120);
          const wTxt = repairSpanishBrokenAccents(this._decodeXmlEntities(m[4] || ''));
          if (!wTxt) continue;
          rawWords.push({ wStartRaw, wDurMs, text: wTxt });
        }
        if (rawWords.length === 0) continue;

        const isRelative = lineStartMs > 2000 && rawWords[0].wStartRaw < lineStartMs - 1200 && rawWords[0].wStartRaw < lineDurMs + 500;
        const words = [];
        for (const rw of rawWords) {
          const absStartMs = isRelative ? (lineStartMs + rw.wStartRaw) : rw.wStartRaw;
          const startSec = Math.max(0, absStartMs / 1000);
          const endSec = Math.max(startSec + 0.06, (absStartMs + rw.wDurMs) / 1000);
          if (!rw.text.trim()) {
            if (words.length > 0 && !/\s$/.test(words[words.length - 1].text)) {
              words[words.length - 1].text += ' ';
            }
            continue;
          }
          words.push({ timeSec: +startSec.toFixed(3), endSec: +endSec.toFixed(3), text: rw.text });
        }
        if (words.length === 0) continue;
        words[words.length - 1].text = words[words.length - 1].text.replace(/\s+$/, '');
        const fullText = words.map(w => w.text).join('').replace(/\s+/g, ' ').trim();
        const startSec = +(Math.min(lineStartMs / 1000, words[0].timeSec)).toFixed(3);
        const endSec = +(Math.max((lineStartMs + Math.max(300, lineDurMs)) / 1000, words[words.length - 1].endSec)).toFixed(3);
        if (!fullText || this._isCreditOrMetadataLine(fullText, startSec, track)) continue;

        parsed.push({
          timeSec: startSec,
          endTimeSec: endSec,
          text: fullText,
          words,
          hasNativeWordTiming: words.length >= 2,
          _rawLrcTimeSec: startSec,
          _rawLrcEndTimeSec: endSec
        });
      }

      parsed.sort((a, b) => a.timeSec - b.timeSec);
      return parsed;
    }

    parseTtml(ttmlXml, options = {}) {
      const track = options.track || null;
      const xml = String(ttmlXml || '');
      if (!xml.includes('<p')) return [];

      // Extraer traducciones en cabecera <translations><translation xml:lang="..."><text for="L1">...
      const metaTrans = new Map();
      const trBlockRe = /<translation\b([^>]*)>([\s\S]*?)<\/translation>/gi;
      let trM;
      while ((trM = trBlockRe.exec(xml)) !== null) {
        const langM = trM[1].match(/(?:xml:)?lang\s*=\s*["']([^"']+)["']/i);
        const lang = langM ? langM[1].toLowerCase().split('-')[0] : '';
        if (!lang) continue;
        const txtRe = /<text\b[^>]*\bfor\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/text>/gi;
        let tM;
        while ((tM = txtRe.exec(trM[2])) !== null) {
          const forKey = tM[1].trim();
          const val = repairSpanishBrokenAccents(this._decodeXmlEntities(tM[2].replace(/<[^>]+>/g, ''))).replace(/\s+/g, ' ').trim();
          if (forKey && val) {
            if (!metaTrans.has(forKey)) metaTrans.set(forKey, {});
            metaTrans.get(forKey)[lang] = val;
          }
        }
      }

      const parsed = [];
      const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
      let pM;
      while ((pM = pRe.exec(xml)) !== null) {
        const attrs = pM[1] || '';
        const beginM = attrs.match(/\bbegin\s*=\s*["']([^"']+)["']/i);
        const endM = attrs.match(/\bend\s*=\s*["']([^"']+)["']/i);
        const keyM = attrs.match(/\b(?:itunes:)?key\s*=\s*["']([^"']+)["']/i);
        const lineKey = keyM ? keyM[1].trim() : '';

        let pStart = beginM ? this._parseTtmlTimestampToSec(beginM[1]) : NaN;
        let pEnd = endM ? this._parseTtmlTimestampToSec(endM[1]) : NaN;
        const cleanInner = this._stripBgSpansFromTtml(pM[2] || '');

        const inlineTrans = {};
        const withoutTrans = cleanInner.replace(/<span\b([^>]*\b(?:ttm:)?role\s*=\s*["']x-translation["'][^>]*)>([\s\S]*?)<\/span>/gi, (_, sAttrs, sBody) => {
          const lm = sAttrs.match(/(?:xml:)?lang\s*=\s*["']([^"']+)["']/i);
          const lang = lm ? lm[1].toLowerCase().split('-')[0] : 'trans';
          const val = repairSpanishBrokenAccents(this._decodeXmlEntities(sBody.replace(/<[^>]+>/g, ''))).replace(/\s+/g, ' ').trim();
          if (val) inlineTrans[lang] = val;
          return '';
        });

        const words = [];
        const spanRe = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
        let sM;
        let lastSpanEndIdx = -1;
        while ((sM = spanRe.exec(withoutTrans)) !== null) {
          const sAttrs = sM[1] || '';
          if (/\b(?:ttm:)?role\s*=\s*["']x-(?:bg|roman|translation)["']/i.test(sAttrs)) continue;
          const sbM = sAttrs.match(/\bbegin\s*=\s*["']([^"']+)["']/i);
          const seM = sAttrs.match(/\bend\s*=\s*["']([^"']+)["']/i);
          if (!sbM) continue;
          const ws = this._parseTtmlTimestampToSec(sbM[1]);
          const weRaw = seM ? this._parseTtmlTimestampToSec(seM[1]) : NaN;
          if (!Number.isFinite(ws)) continue;

          // Detectar si había espacio entre la etiqueta </span> anterior y este <span>
          if (lastSpanEndIdx >= 0 && words.length > 0) {
            const between = withoutTrans.slice(lastSpanEndIdx, sM.index);
            if (/\s/.test(between) && !/\s$/.test(words[words.length - 1].text)) {
              words[words.length - 1].text += ' ';
            }
          }
          lastSpanEndIdx = sM.index + sM[0].length;

          const sTxt = repairSpanishBrokenAccents(this._decodeXmlEntities(sM[2].replace(/<[^>]+>/g, '')));
          if (!sTxt.trim()) {
            if (words.length > 0 && !/\s$/.test(words[words.length - 1].text)) {
              words[words.length - 1].text += ' ';
            }
            continue;
          }
          words.push({
            timeSec: +Math.max(0, ws).toFixed(3),
            endSec: Number.isFinite(weRaw) && weRaw > ws + 0.03 ? +weRaw.toFixed(3) : NaN,
            text: sTxt
          });
        }

        const plainTxt = words.length > 0
          ? words.map(w => w.text).join('').replace(/\s+/g, ' ').trim()
          : repairSpanishBrokenAccents(this._decodeXmlEntities(withoutTrans.replace(/<[^>]+>/g, ''))).replace(/\s+/g, ' ').trim();

        if (!Number.isFinite(pStart) && words.length > 0) pStart = words[0].timeSec;
        if (!Number.isFinite(pStart) || !plainTxt) continue;
        if (this._isCreditOrMetadataLine(plainTxt, pStart, track)) continue;

        if (!Number.isFinite(pEnd)) {
          const lastW = words[words.length - 1];
          pEnd = (lastW && Number.isFinite(lastW.endSec)) ? lastW.endSec : (pStart + 3.2);
        }
        pEnd = Math.max(pStart + 0.35, pEnd);

        if (words.length > 0) {
          words[words.length - 1].text = words[words.length - 1].text.replace(/\s+$/, '');
          for (let wi = 0; wi < words.length; wi++) {
            if (!Number.isFinite(words[wi].endSec)) {
              const nxtW = words[wi + 1];
              words[wi].endSec = +Math.max(words[wi].timeSec + 0.06, nxtW ? nxtW.timeSec : pEnd).toFixed(3);
            }
          }
        }

        const combinedTrans = { ...(lineKey && metaTrans.get(lineKey) ? metaTrans.get(lineKey) : {}), ...inlineTrans };
        const entry = {
          timeSec: +Math.max(0, pStart).toFixed(3),
          endTimeSec: +pEnd.toFixed(3),
          text: plainTxt,
          _rawLrcTimeSec: +Math.max(0, pStart).toFixed(3),
          _rawLrcEndTimeSec: +pEnd.toFixed(3)
        };
        if (words.length >= 1) {
          entry.words = words;
          entry.hasNativeWordTiming = words.length >= 2;
        }
        if (Object.keys(combinedTrans).length > 0) {
          entry.translations = combinedTrans;
        }
        parsed.push(entry);
      }

      parsed.sort((a, b) => a.timeSec - b.timeSec);
      return parsed;
    }

    parseLyricsPlusJson(payload, options = {}) {
      const track = options.track || null;
      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.lyrics)) return [];
      const parsed = [];

      for (const item of payload.lyrics) {
        if (!item || typeof item !== 'object') continue;
        const lineStartMs = Number(item.time);
        const lineDurMs = Number(item.duration);
        if (!Number.isFinite(lineStartMs) || lineStartMs < 0) continue;

        const rawSyl = Array.isArray(item.syllabus) && item.syllabus.length > 0
          ? item.syllabus
          : (Array.isArray(item.words) && item.words.length > 0 ? item.words : null);
        const words = [];
        if (rawSyl) {
          for (let i = 0; i < rawSyl.length; i++) {
            const s = rawSyl[i];
            if (!s || s.isBackground) continue;
            const st = Number(s.time);
            const sd = Number(s.duration);
            let sTxt = repairSpanishBrokenAccents(this._decodeXmlEntities(String(s.text ?? '')));
            if (!sTxt || !Number.isFinite(st)) continue;
            if (!sTxt.trim()) {
              if (words.length > 0 && !/\s$/.test(words[words.length - 1].text)) words[words.length - 1].text += ' ';
              continue;
            }
            const nextS = rawSyl[i + 1];
            const endMs = (Number.isFinite(sd) && sd > 20)
              ? (st + sd)
              : (nextS && Number.isFinite(Number(nextS.time)) && Number(nextS.time) > st ? Number(nextS.time) : (st + 260));
            if (s.isPart === false && nextS && !/\s$/.test(sTxt) && !/^\s/.test(String(nextS.text || '')) && /[A-Za-zÀ-ÿ0-9]/.test(sTxt.slice(-1))) {
              sTxt += ' ';
            }
            words.push({
              timeSec: +(Math.max(0, st) / 1000).toFixed(3),
              endSec: +(Math.max(st + 50, endMs) / 1000).toFixed(3),
              text: sTxt
            });
          }
        }

        const rawText = repairSpanishBrokenAccents(this._decodeXmlEntities(String(item.text || ''))).replace(/\s+/g, ' ').trim();
        const fullText = rawText || words.map(w => w.text).join('').replace(/\s+/g, ' ').trim();
        const startSec = +(lineStartMs / 1000).toFixed(3);
        if (!fullText || this._isCreditOrMetadataLine(fullText, startSec, track)) continue;
        if (words.length > 0) words[words.length - 1].text = words[words.length - 1].text.replace(/\s+$/, '');
        const endSec = +(Math.max(
          startSec + 0.35,
          Number.isFinite(lineDurMs) && lineDurMs > 100 ? ((lineStartMs + lineDurMs) / 1000) : (words.length > 0 ? words[words.length - 1].endSec : startSec + 3.0)
        )).toFixed(3);

        const entry = {
          timeSec: startSec,
          endTimeSec: endSec,
          text: fullText,
          _rawLrcTimeSec: startSec,
          _rawLrcEndTimeSec: endSec
        };
        if (words.length >= 1) {
          entry.words = words;
          entry.hasNativeWordTiming = words.length >= 2;
        }
        parsed.push(entry);
      }

      parsed.sort((a, b) => a.timeSec - b.timeSec);
      return parsed;
    }

    normalizeRichLines(rawLines, options = {}) {
      const track = options.track || null;
      if (!Array.isArray(rawLines) || rawLines.length === 0) return [];
      const out = [];
      for (const raw of rawLines) {
        if (!raw || typeof raw !== 'object') continue;
        const startSec = Number(raw.timeSec);
        const text = repairSpanishBrokenAccents(this._decodeXmlEntities(String(raw.text || ''))).replace(/\s+/g, ' ').trim();
        if (!Number.isFinite(startSec) || startSec < 0 || !text) continue;
        if (text.includes('\ufffd') || /[\u0080-\u009f]/.test(text)) continue;
        if (this._isCreditOrMetadataLine(text, startSec, track)) continue;

        let endSec = Number(raw.endTimeSec);
        if (!Number.isFinite(endSec) || endSec <= startSec + 0.2) endSec = startSec + 3.2;

        const entry = {
          timeSec: +startSec.toFixed(3),
          endTimeSec: +endSec.toFixed(3),
          text,
          _rawLrcTimeSec: +startSec.toFixed(3),
          _rawLrcEndTimeSec: +endSec.toFixed(3)
        };
        if (Array.isArray(raw.words) && raw.words.length >= 1) {
          const cleanWords = [];
          for (let wi = 0; wi < raw.words.length; wi++) {
            const w = raw.words[wi];
            if (!w) continue;
            const ws = Number(w.timeSec);
            const wt = repairSpanishBrokenAccents(this._decodeXmlEntities(String(w.text ?? '')));
            if (!Number.isFinite(ws) || !wt.trim()) continue;
            const nxt = raw.words[wi + 1];
            const we = (Number.isFinite(Number(w.endSec)) && Number(w.endSec) > ws + 0.03)
              ? Number(w.endSec)
              : (nxt && Number.isFinite(Number(nxt.timeSec)) && Number(nxt.timeSec) > ws + 0.03 ? Number(nxt.timeSec) : endSec);
            cleanWords.push({
              timeSec: +Math.max(0, ws).toFixed(3),
              endSec: +Math.max(ws + 0.06, we).toFixed(3),
              text: wt
            });
          }
          if (cleanWords.length >= 1) {
            cleanWords[cleanWords.length - 1].text = cleanWords[cleanWords.length - 1].text.replace(/\s+$/, '');
            entry.words = cleanWords;
            entry.hasNativeWordTiming = Boolean(raw.hasNativeWordTiming || cleanWords.length >= 2);
          }
        }
        if (raw.translations && typeof raw.translations === 'object') {
          entry.translations = { ...raw.translations };
        }
        out.push(entry);
      }

      out.sort((a, b) => a.timeSec - b.timeSec);
      for (let i = 0; i < out.length; i++) {
        if (i + 1 < out.length && out[i].endTimeSec > out[i + 1].timeSec - 0.04) {
          out[i].endTimeSec = +Math.max(out[i].timeSec + 0.35, out[i + 1].timeSec - 0.04).toFixed(3);
        }
      }
      return out;
    }

    _parseCandidateToLines(item, track = null) {
      if (!item || typeof item !== 'object') return [];
      if (Array.isArray(item.richLines) && item.richLines.length >= 3) {
        const norm = this.normalizeRichLines(item.richLines, { track });
        if (norm.length >= 3) return norm;
      }
      if (typeof item.ttml === 'string' && item.ttml.includes('<p')) {
        const fromTtml = this.parseTtml(item.ttml, { track });
        if (fromTtml.length >= 3) return fromTtml;
      }
      if (typeof item.yrc === 'string' && /^\[\d+,\d+\]/m.test(item.yrc)) {
        const fromYrc = this.parseNeteaseYrc(item.yrc, { track });
        if (fromYrc.length >= 3) return fromYrc;
      }
      if (item.lyricsPlusPayload && Array.isArray(item.lyricsPlusPayload.lyrics)) {
        const fromLp = this.parseLyricsPlusJson(item.lyricsPlusPayload, { track });
        if (fromLp.length >= 3) return fromLp;
      }
      if (typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim()) {
        const raw = item.syncedLyrics.trim();
        if (raw.startsWith('<') && raw.includes('<p')) {
          return this.parseTtml(raw, { track });
        }
        if (/^\[\d+,\d+\]/m.test(raw)) {
          return this.parseNeteaseYrc(raw, { track });
        }
        if (raw.includes('[')) {
          return this.parseLrc(raw, { track });
        }
      }
      return [];
    }

    _isNativeChartTextCorrupted(lines) {
      if (!Array.isArray(lines) || lines.length < 4) return true;
      let badTokenCount = 0;
      let totalWords = 0;
      const garbledRe = /\b(?:lque|yyp|teco|qeu|dlr|stdo|xqz|kjh|bvc|zxc)\b|[bcdfghjklmnpqrstvwxyzñ]{4,}/i;
      for (const l of lines) {
        const txt = String(l?.text || '').trim();
        if (!txt) continue;
        const wList = txt.split(/\s+/).filter(Boolean);
        for (const w of wList) {
          totalWords++;
          const cleanW = w.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
          if (cleanW.length >= 3 && !/[aeiouáéíóúüAEIOUÁÉÍÓÚÜyY]/.test(cleanW)) {
            badTokenCount += 2;
          } else if (garbledRe.test(cleanW)) {
            badTokenCount += 2;
          }
        }
        if (Array.isArray(l.words)) {
          for (const sw of l.words) {
            const st = String(sw?.text || '').replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
            if (st.length >= 3 && !/[aeiouáéíóúüAEIOUÁÉÍÓÚÜyY]/.test(st)) {
              badTokenCount += 2;
            } else if (garbledRe.test(st)) {
              badTokenCount += 2;
            }
          }
        }
      }
      return totalWords < 8 || badTokenCount >= 2 || (badTokenCount / Math.max(1, totalWords)) > 0.06;
    }

    convertNativeLyricsArrayToLines(nativeLyrics) {
      if (!Array.isArray(nativeLyrics) || nativeLyrics.length === 0) return [];
      const rawJsonCheck = JSON.stringify(nativeLyrics);
      if (rawJsonCheck.includes('\ufffd') || /[\u0080-\u009f]/.test(rawJsonCheck)) return [];

      const lines = [];
      for (const verse of nativeLyrics) {
        if (!Array.isArray(verse) || verse.length === 0) continue;
        let lineText = '';
        let firstTimeSec = null;
        let lastEndSec = 0;
        const words = [];

        for (let si = 0; si < verse.length; si++) {
          const syl = verse[si];
          if (!syl) continue;
          const rawSec = Number.isFinite(Number(syl.time)) ? Number(syl.time) : 0;
          const tSec = Math.max(0, rawSec / 1000);
          const durSec = Math.max(0.12, (Number(syl.dur) || 260) / 1000);
          const rawT = repairSpanishBrokenAccents(String(syl.text !== undefined && syl.text !== null ? syl.text : ''));
          let cleanToken = rawT.replace(/~/g, '');
          if (!cleanToken.trim()) continue;
          // Reparar tokens corruptos comunes en charts antiguos
          cleanToken = cleanToken
            .replace(/\blque\b/gi, 'lo que ')
            .replace(/\bteco\b/gi, 'te co')
            .replace(/\byyp\b/gi, 'y ya pongo ');
          if (firstTimeSec === null) firstTimeSec = tSec;
          lastEndSec = Math.max(lastEndSec, tSec + durSec);
          words.push({ timeSec: +tSec.toFixed(3), endSec: +(tSec + durSec).toFixed(3), text: cleanToken });
          lineText += cleanToken;
        }
        const finalTxt = repairSpanishBrokenAccents(lineText.replace(/\s+/g, ' ').trim());
        if (firstTimeSec !== null && finalTxt && !/^[\s♪♫▲*~.\-]+$/.test(finalTxt)) {
          lines.push({
            timeSec: +firstTimeSec.toFixed(2),
            endTimeSec: +Math.max(firstTimeSec + 0.5, lastEndSec).toFixed(2),
            text: finalTxt,
            words: words.length > 1 ? words : undefined,
            hasNativeWordTiming: words.length > 1,
            elasticOffsetSec: 0
          });
        }
      }
      lines.sort((a, b) => a.timeSec - b.timeSec);
      for (let i = 0; i < lines.length; i++) {
        if (i + 1 < lines.length) {
          lines[i].endTimeSec = +Math.min(lines[i].endTimeSec, Math.max(lines[i].timeSec + 0.4, lines[i + 1].timeSec - 0.08)).toFixed(2);
        }
      }
      if (this._isNativeChartTextCorrupted(lines)) {
        return [];
      }
      return lines;
    }

    async _tryLoadNativeChartLyrics(track) {
      if (!track) return null;
      if (Array.isArray(track.notes) && track.notes.some(n => {
        const s = String(n?.lyric || n?.text || n?.syllable || '');
        return s.includes('\ufffd') || /[\u0080-\u009f]/.test(s);
      })) {
        return null;
      }

      const rawId = String(track.id || '').replace(/^top_/, '').replace(/^comm_/, '');
      let rawLyrics = (Array.isArray(track.lyrics) && track.lyrics.length > 0)
        ? track.lyrics
        : (track.chartData && Array.isArray(track.chartData.lyrics) && track.chartData.lyrics.length > 0 ? track.chartData.lyrics : null);

      if (!rawLyrics && typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getChart === 'function') {
        try {
          const cached = await window.IndexedDBStorage.getChart(track.id).catch(() => null) ||
                         await window.IndexedDBStorage.getChart(`top_${rawId}`).catch(() => null) ||
                         await window.IndexedDBStorage.getChart(rawId).catch(() => null);
          if (cached && Array.isArray(cached.lyrics) && cached.lyrics.length > 0) {
            rawLyrics = cached.lyrics;
          }
        } catch (_) {}
      }

      if (!rawLyrics) {
        const bundledTopCharts = new Set(['david_bustamante_abrazame_muy_fuerte.json']);
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
        if (track.chart_url && bundledTopCharts.has(track.chart_url)) {
          try {
            const resp = await fetch(`./songs/${track.chart_url}`);
            if (resp.ok) {
              const j = await resp.json();
              if (j && Array.isArray(j.lyrics) && j.lyrics.length > 0) rawLyrics = j.lyrics;
            }
          } catch (_) {}
        } else if (String(track.id || '').startsWith('comm_') && rawId) {
          try {
            const resp = await fetch(`${baseUrl}/songs/${encodeURIComponent(rawId)}/chart.json`);
            if (resp.ok) {
              const j = await resp.json();
              if (j && Array.isArray(j.lyrics) && j.lyrics.length > 0) rawLyrics = j.lyrics;
            }
          } catch (_) {}
        }
      }

      if (rawLyrics) {
        const converted = this.convertNativeLyricsArrayToLines(rawLyrics);
        if (converted.length >= 4) {
          return converted;
        }
      }
      return null;
    }

    _estimateChorusSecFromLyrics(lines, totalDurationSec = 195) {
      if (Array.isArray(lines) && lines.length >= 6) {
        const counts = new Map();
        for (const l of lines) {
          const norm = this._normMatch(l.text);
          if (norm.split(' ').length < 2) continue;
          counts.set(norm, (counts.get(norm) || 0) + 1);
        }
        const firstChorusLine = lines.find(l => {
          const norm = this._normMatch(l.text);
          return l.timeSec >= 18 && l.timeSec <= Math.min(totalDurationSec * 0.65, 110) && (counts.get(norm) || 0) >= 2;
        });
        if (firstChorusLine) {
          return +Math.max(15, firstChorusLine.timeSec).toFixed(1);
        }
      }
      return Math.round(Math.max(26, Math.min(62, totalDurationSec * 0.27)));
    }

    buildFallbackSyncedLines(plainText, totalDurationSec = 195, track = null) {
      const rawLines = String(plainText || '')
        .split(/\r?\n/)
        .map(l => repairSpanishBrokenAccents(l.trim()))
        .filter(l => l && !l.includes('\ufffd') && !/[\u0080-\u009f]/.test(l) && !this._isCreditOrMetadataLine(l, 0, track));

      if (rawLines.length >= 2) {
        return rawLines.map((text) => ({
          timeSec: null,
          endTimeSec: null,
          text,
          _isPlainOnly: true,
          _isUnalignedPlainLyrics: true
        }));
      }

      return [];
    }

    _extractVocalPhrasesFromLines(parsedLines, maxPhrases = 80) {
      if (!Array.isArray(parsedLines) || parsedLines.length === 0) return [];
      const phrases = [];
      let prevTimeSec = 0;
      for (let i = 0; i < parsedLines.length; i++) {
        if (phrases.length >= maxPhrases) break;
        const line = parsedLines[i];
        const txt = String(line?.text || '').trim();
        if (txt.length < 2 || /^[\(\[♪♫]/.test(txt)) continue;
        const t = Number(line.timeSec) || 0;
        let tNext = null;
        for (let k = i + 1; k < parsedLines.length; k++) {
          const nxtTxt = String(parsedLines[k]?.text || '').trim();
          if (nxtTxt.length >= 2 && !/^[\(\[♪♫]/.test(nxtTxt)) {
            tNext = Number(parsedLines[k].timeSec) || null;
            break;
          }
        }
        const estLen = Math.min(4.2, Math.max(1.5, txt.length * 0.085));
        const tEnd = tNext !== null ? Math.min(t + estLen, Math.max(t + 0.8, tNext - 0.15)) : (t + estLen);
        const gapPrev = phrases.length > 0 ? Math.max(0, t - prevTimeSec) : t;
        prevTimeSec = t;
        phrases.push({ lineIdx: i, ps: t, pe: tEnd, pnext: tNext, gapPrev });
      }
      return phrases;
    }

    _scoreCandidateItem(item, parsed, targetDurationSec = 0, track = null, timingType = 'line') {
      if (!parsed || parsed.length < 3) return { score: -999, titleMatched: false, artistMatched: false };

      const repTitle = repairSpanishBrokenAccents(track?.title || '');
      const repArtist = repairSpanishBrokenAccents(track?.artist || '');
      const rawTrackTitleLower = repTitle.toLowerCase();
      const qCombinedNorm = this._normMatch(`${repTitle} ${repArtist}`);
      const cleanTitleNorm = this._normMatch(this._cleanSearchTerm(repTitle));
      const primaryArtistNorm = this._normMatch(this._extractPrimaryArtist(repArtist));
      const fullArtistNorm = this._normMatch(this._cleanSearchTerm(repArtist));
      const isSoundtrackArtist = this._isSoundtrackOrGenericArtist(repArtist);

      const rawCandTitle = repairSpanishBrokenAccents(item.trackName || item.name || '');
      const rawCandAlbum = repairSpanishBrokenAccents(item.albumName || '');
      const candMetaLower = `${rawCandTitle} ${rawCandAlbum}`.toLowerCase();
      const itemTitleNorm = this._normMatch(rawCandTitle);
      const cleanCandTitleNorm = this._normMatch(this._cleanSearchTerm(rawCandTitle));
      const itemArtistNorm = this._normMatch(repairSpanishBrokenAccents(item.artistName || ''));
      const itemPrimaryArtistNorm = this._normMatch(this._extractPrimaryArtist(item.artistName || ''));
      const itemAlbumNorm = this._normMatch(rawCandAlbum);

      let score = item._isBuiltInCustom ? 220 : 0;
      let titleMatched = Boolean(item._isBuiltInCustom);
      let artistMatched = Boolean(item._isBuiltInCustom);

      const titleStop = new Set(['the', 'and', 'for', 'with', 'los', 'las', 'del', 'una', 'por', 'con', 'para', 'de', 'la', 'el', 'en', 'un', 'al', 'lo']);
      const titleWords = cleanTitleNorm.split(' ').filter(w => w.length >= 2 && !titleStop.has(w));
      if (!item._isBuiltInCustom && cleanTitleNorm && itemTitleNorm) {
        if (itemTitleNorm === cleanTitleNorm || cleanCandTitleNorm === cleanTitleNorm) {
          score += 80;
          titleMatched = true;
        } else if (itemTitleNorm.includes(cleanTitleNorm) || cleanTitleNorm.includes(itemTitleNorm) || (cleanCandTitleNorm && (cleanCandTitleNorm.includes(cleanTitleNorm) || cleanTitleNorm.includes(cleanCandTitleNorm)))) {
          score += 56;
          titleMatched = true;
        } else if (titleWords.length > 0) {
          let matchedWords = 0;
          for (const tw of titleWords) {
            if (itemTitleNorm.includes(tw) || (tw.length >= 5 && itemTitleNorm.split(' ').some(iw => Math.abs(iw.length - tw.length) <= 1 && (iw.startsWith(tw.slice(0, 4)) || tw.startsWith(iw.slice(0, 4)))))) {
              matchedWords++;
            }
          }
          if (matchedWords > 0) {
            score += Math.round((matchedWords / titleWords.length) * 42);
            if (matchedWords / titleWords.length >= 0.5) titleMatched = true;
          } else {
            if (!primaryArtistNorm || !itemArtistNorm.includes(primaryArtistNorm)) {
              return { score: -999, titleMatched: false, artistMatched: false };
            }
            score -= 55;
          }
        }
      }

      if (!item._isBuiltInCustom) {
        if (isSoundtrackArtist) {
          if (primaryArtistNorm && (itemAlbumNorm.includes(primaryArtistNorm) || itemArtistNorm.includes(primaryArtistNorm) || itemTitleNorm.includes(primaryArtistNorm))) {
            score += 45;
            artistMatched = true;
          } else if (titleMatched) {
            score += 20;
            artistMatched = true;
          }
        } else if (primaryArtistNorm && itemArtistNorm) {
          const reqTokens = primaryArtistNorm.split(' ').filter(Boolean);
          const candTokens = (itemPrimaryArtistNorm || itemArtistNorm).split(' ').filter(Boolean);
          const firstReq = reqTokens[0] || '';
          const firstCand = candTokens[0] || '';

          if (
            itemArtistNorm === primaryArtistNorm ||
            itemPrimaryArtistNorm === primaryArtistNorm ||
            itemArtistNorm.includes(primaryArtistNorm) ||
            primaryArtistNorm.includes(itemArtistNorm) ||
            (fullArtistNorm && (itemArtistNorm.includes(fullArtistNorm) || fullArtistNorm.includes(itemArtistNorm))) ||
            (firstReq.length >= 4 && firstReq === firstCand && (reqTokens.length === 1 || candTokens.length === 1))
          ) {
            score += 65;
            artistMatched = true;
          } else if (firstReq.length >= 3 && firstCand.length >= 3 && firstReq !== firstCand && reqTokens.length >= 2 && candTokens.length >= 2 && reqTokens[reqTokens.length - 1] === candTokens[candTokens.length - 1]) {
            score -= 95;
            artistMatched = false;
          } else {
            const artistTokens = fullArtistNorm.split(' ').filter(w => w.length >= 4);
            const sharedFirstToken = firstReq.length >= 4 && itemArtistNorm.includes(firstReq);
            const sharedToken = artistTokens.some(tok => itemArtistNorm.includes(tok));
            if (sharedFirstToken) {
              score += 42;
              artistMatched = true;
            } else if (sharedToken && reqTokens.length === 1) {
              score += 28;
              artistMatched = true;
            } else {
              score -= 45;
            }
          }
        }
      }

      const badVersionRe = /\b(remake|remix|rmx|live|en\s*vivo|en\s*directo|ao\s*vivo|cover|karaoke|tribute|parody|sped\s*up|slowed|nightcore|acustico|acoustic|instrumental)\b/i;
      if (badVersionRe.test(candMetaLower) && !badVersionRe.test(rawTrackTitleLower) && !badVersionRe.test(qCombinedNorm)) {
        score -= 160;
      }
      const liveBanterRe = /\b(con nosotros familia|palmas arriba|todo el mundo cantando|en vivo desde|estadio river|muchas gracias buenas noches|como dice|fuerte el aplauso)\b/i;
      const sampleText = String(item.syncedLyrics || '') || parsed.slice(0, 12).map(l => l.text).join(' ');
      if (liveBanterRe.test(sampleText) && !badVersionRe.test(rawTrackTitleLower)) {
        score -= 140;
      }
      if (item.isCaptionFallback) {
        score -= 140;
      }

      const hasRealDur = Number.isFinite(targetDurationSec) && targetDurationSec > 38;
      const lastLineSec = Number(parsed[parsed.length - 1]?.timeSec) || 0;
      const itemDur = Number(item.duration) || Number(parsed._lrcLengthSec) || (lastLineSec + 8);
      let severeDurMismatch = false;
      if (hasRealDur && Number.isFinite(itemDur) && itemDur > 38) {
        const durDiff = Math.abs(itemDur - targetDurationSec);
        if (durDiff <= 1.5) score += 150;
        else if (durDiff <= 3.0) score += 110;
        else if (durDiff <= 6.0) score += 55;
        else if (durDiff <= 12.0) score += 5;
        else if (durDiff > 15.0) {
          score -= Math.min(260, Math.round(durDiff * 9));
          severeDurMismatch = true;
        }
        if (lastLineSec > targetDurationSec + 10) {
          score -= 120;
          severeDurMismatch = true;
        }
      }

      if (parsed.length >= 15) score += 6;
      if (!severeDurMismatch && !item.isCaptionFallback) {
        if (timingType === 'syllable') score += 48;
        else if (timingType === 'word') score += 34;
        else if (parsed.some(p => p.hasNativeWordTiming && Array.isArray(p.words) && p.words.length > 1)) score += 28;
      }

      return { score, titleMatched, artistMatched };
    }

    _computeEnvelopeFromAudioBuffer(audioBuf) {
      if (!audioBuf) return null;
      const sr = Number(audioBuf.sampleRate) || 44100;
      const ch0 = audioBuf.getChannelData(0);
      const ch1 = (audioBuf.numberOfChannels > 1) ? audioBuf.getChannelData(1) : null;
      const dur = Number(audioBuf.duration) || (ch0.length / sr);
      if (!ch0 || ch0.length < sr * 2 || !Number.isFinite(dur) || dur < 2) return null;

      // 20 Hz (50 ms/frame): doble precisión temporal en ataques/cierres vocales con el mismo coste de muestreo
      const FRAME_HZ = 20;
      const nFrames = Math.max(40, Math.floor(dur * FRAME_HZ));
      const step = Math.max(1, Math.floor(sr / 11025));
      const srEff = sr / step;

      // Filtro paso banda vocal (350 Hz - 2800 Hz) con separación Mid/Side (voz centrada vs acompañamiento estéreo)
      const dt = 1 / srEff;
      const rcHp = 1 / (2 * Math.PI * 350);
      const aHp = rcHp / (rcHp + dt);
      const rcLp = 1 / (2 * Math.PI * 2800);
      const aLp = dt / (rcLp + dt);

      let prevMidIn = 0;
      let hpMidOut = 0;
      let lpMidOut = 0;
      let prevSideIn = 0;
      let hpSideOut = 0;
      let lpSideOut = 0;

      const rawTotal = new Float32Array(nFrames);
      const rawVoice = new Float32Array(nFrames);
      const rawLogSalience = new Float32Array(nFrames);
      const nonZeroTotal = [];
      const nonZeroVoice = [];
      const activeLogSal = [];

      for (let f = 0; f < nFrames; f++) {
        const sStart = Math.floor((f / FRAME_HZ) * sr);
        const sEnd = Math.min(ch0.length, Math.floor(((f + 1) / FRAME_HZ) * sr));
        let sumTotal = 0;
        let sumMidVoice = 0;
        let sumSideVoice = 0;
        let cnt = 0;
        for (let s = sStart; s < sEnd; s += step) {
          const l = ch0[s];
          const r = ch1 ? ch1[s] : l;
          const mid = 0.5 * (l + r);
          const side = ch1 ? 0.5 * (l - r) : 0;
          sumTotal += mid * mid + 0.35 * side * side;

          hpMidOut = aHp * (hpMidOut + mid - prevMidIn);
          prevMidIn = mid;
          lpMidOut = lpMidOut + aLp * (hpMidOut - lpMidOut);
          sumMidVoice += lpMidOut * lpMidOut;

          if (ch1) {
            hpSideOut = aHp * (hpSideOut + side - prevSideIn);
            prevSideIn = side;
            lpSideOut = lpSideOut + aLp * (hpSideOut - lpSideOut);
            sumSideVoice += lpSideOut * lpSideOut;
          }
          cnt++;
        }
        const rmsT = cnt > 0 ? Math.sqrt(sumTotal / cnt) : 0;
        const midV = cnt > 0 ? Math.sqrt(sumMidVoice / cnt) : 0;
        const sideV = cnt > 0 ? Math.sqrt(sumSideVoice / cnt) : 0;
        const centerFocus = ch1 ? Math.min(1.25, (midV + 0.002) / (midV + 0.55 * sideV + 0.002)) : 1.0;
        const rmsV = midV * centerFocus;
        rawTotal[f] = rmsT;
        rawVoice[f] = rmsV;

        // Saliencia vocal log-comprimida (iguala estrofas suaves y estribillos fuertes; rechaza bombos/bajos y guitarras panoramizadas)
        const centerW = ch1 ? Math.min(1.45, (midV + 0.001) / (midV + 0.65 * sideV + 0.001)) : 1.0;
        const bandW = Math.min(1.50, (midV + 0.0005) / (rmsT * 0.72 + 0.0005));
        const logSal = Math.log10(midV * centerW * Math.pow(bandW, 0.55) + 1e-5);
        rawLogSalience[f] = logSal;

        if (rmsT > 0.0005) nonZeroTotal.push(rmsT);
        if (rmsV > 0.0003) nonZeroVoice.push(rmsV);
        if (rmsT > 0.0020) activeLogSal.push(logSal);
      }

      if (nonZeroTotal.length < 15) return null;
      nonZeroTotal.sort((a, b) => a - b);
      nonZeroVoice.sort((a, b) => a - b);
      const p90T = nonZeroTotal[Math.min(nonZeroTotal.length - 1, Math.floor(nonZeroTotal.length * 0.90))] || 0.1;
      const p90V = nonZeroVoice[Math.min(nonZeroVoice.length - 1, Math.floor(nonZeroVoice.length * 0.90))] || p90T * 0.5;
      const silenceCutT = Math.max(0.0015, p90T * 0.045);

      const envTotal = new Float32Array(nFrames);
      const envVoice = new Float32Array(nFrames);
      for (let f = 0; f < nFrames; f++) {
        const lT = Math.min(1.5, rawTotal[Math.max(0, f - 1)] / p90T);
        const cT = Math.min(1.5, rawTotal[f] / p90T);
        const rT = Math.min(1.5, rawTotal[Math.min(nFrames - 1, f + 1)] / p90T);
        envTotal[f] = 0.25 * lT + 0.5 * cT + 0.25 * rT;

        const lV = Math.min(1.5, rawVoice[Math.max(0, f - 1)] / Math.max(1e-5, p90V));
        const cV = Math.min(1.5, rawVoice[f] / Math.max(1e-5, p90V));
        const rV = Math.min(1.5, rawVoice[Math.min(nFrames - 1, f + 1)] / Math.max(1e-5, p90V));
        envVoice[f] = 0.25 * lV + 0.5 * cV + 0.25 * rV;
      }

      const envOnset = new Float32Array(nFrames);
      for (let f = 1; f < nFrames; f++) {
        const diff = envVoice[f] - envVoice[f - 1];
        envOnset[f] = diff > 0 ? Math.min(1.2, diff * 1.4) : 0;
      }

      // Contraste de modulación silábica (3-8 Hz): la voz cantada articula sílabas cada ~150-350ms,
      // mientras que colchones de cuerdas/órganos/guitarras sostenidas tienen envolvente plana.
      const salEnhanced = new Float32Array(nFrames);
      const activeSalEnh = [];
      for (let f = 0; f < nFrames; f++) {
        const fL = Math.max(0, f - 3);
        const fR = Math.min(nFrames - 1, f + 3);
        const localAvg = 0.5 * (rawLogSalience[fL] + rawLogSalience[fR]);
        const modPulse = Math.min(0.45, Math.abs(rawLogSalience[f] - localAvg));
        const val = rawLogSalience[f] + 0.22 * modPulse;
        salEnhanced[f] = val;
        if (rawTotal[f] >= silenceCutT) activeSalEnh.push(val);
      }

      // Curva Sigmoid Vocal-VAD híbrida (62% global + 38% ventana rodante ±12s O(N)) + vadOnset / vadOffset
      const vadRaw = new Float32Array(nFrames);
      const vadCurve = new Float32Array(nFrames);
      const vadOnset = new Float32Array(nFrames);
      const vadOffset = new Float32Array(nFrames);
      if (activeSalEnh.length >= 15) {
        activeSalEnh.sort((a, b) => a - b);
        const p25 = activeSalEnh[Math.floor(activeSalEnh.length * 0.25)];
        const p55 = activeSalEnh[Math.floor(activeSalEnh.length * 0.55)];
        const p85 = activeSalEnh[Math.min(activeSalEnh.length - 1, Math.floor(activeSalEnh.length * 0.85))];
        const dynRange = Math.max(0.24, p85 - p25);
        const midThr = p55 - 0.06 * dynRange;
        const spread = Math.max(0.14, dynRange * 0.36);

        // Sumas prefijas O(N) para normalización local en ventana ±12s (captura estrofas acústicas suaves y estribillos densos)
        const prefSum = new Float64Array(nFrames + 1);
        const prefSq = new Float64Array(nFrames + 1);
        const prefCnt = new Int32Array(nFrames + 1);
        for (let f = 0; f < nFrames; f++) {
          const isAct = rawTotal[f] >= silenceCutT ? 1 : 0;
          const v = isAct ? salEnhanced[f] : 0;
          prefSum[f + 1] = prefSum[f] + v;
          prefSq[f + 1] = prefSq[f] + v * v;
          prefCnt[f + 1] = prefCnt[f] + isAct;
        }
        const halfWin = 12 * FRAME_HZ; // ±12s

        for (let f = 0; f < nFrames; f++) {
          if (rawTotal[f] < silenceCutT) {
            vadRaw[f] = 0;
          } else {
            const zGlobal = (salEnhanced[f] - midThr) / spread;
            const w0 = Math.max(0, f - halfWin);
            const w1 = Math.min(nFrames, f + halfWin + 1);
            const cntW = prefCnt[w1] - prefCnt[w0];
            let zLocal = zGlobal;
            if (cntW >= 30) {
              const meanW = (prefSum[w1] - prefSum[w0]) / cntW;
              const varW = Math.max(0, (prefSq[w1] - prefSq[w0]) / cntW - meanW * meanW);
              const stdW = Math.max(spread * 0.65, Math.sqrt(varW));
              zLocal = (salEnhanced[f] - (meanW - 0.08 * stdW)) / stdW;
            }
            const z = 0.62 * zGlobal + 0.38 * zLocal;
            vadRaw[f] = 1.0 / (1.0 + Math.exp(-Math.max(-12, Math.min(12, z))));
          }
        }
        for (let f = 0; f < nFrames; f++) {
          const a = vadRaw[Math.max(0, f - 1)];
          const b = vadRaw[f];
          const c = vadRaw[Math.min(nFrames - 1, f + 1)];
          vadCurve[f] = 0.22 * a + 0.56 * b + 0.22 * c;
        }
        // Flujo direccional O(N) de inicio (0->1) y fin (1->0) de frase vocal sobre ventanas ±0.45s
        const vadPref = new Float64Array(nFrames + 1);
        for (let f = 0; f < nFrames; f++) vadPref[f + 1] = vadPref[f] + vadCurve[f];
        const preSpan = Math.round(0.50 * FRAME_HZ);
        const postSpan = Math.round(0.45 * FRAME_HZ);
        for (let f = 0; f < nFrames; f++) {
          const p0 = Math.max(0, f - preSpan);
          const preCnt = f - p0;
          const pre = preCnt > 0 ? (vadPref[f] - vadPref[p0]) / preCnt : 0;
          const q1 = Math.min(nFrames, f + postSpan + 1);
          const postCnt = q1 - f;
          const post = postCnt > 0 ? (vadPref[q1] - vadPref[f]) / postCnt : 0;
          const diff = post - pre;
          vadOnset[f] = diff > 0 ? diff : 0;
          vadOffset[f] = diff < 0 ? -diff : 0;
        }
      }

      const leadMinFrames = Math.max(3, Math.round(0.30 * FRAME_HZ));
      let leadSilenceSec = 0;
      for (let f = 0; f < nFrames - leadMinFrames; f++) {
        let allAbove = true;
        for (let k = 0; k < leadMinFrames; k++) {
          if (envTotal[f + k] < 0.07) { allAbove = false; break; }
        }
        if (allAbove) {
          leadSilenceSec = +(f / FRAME_HZ).toFixed(2);
          break;
        }
      }

      const musicWinFrames = Math.max(15, Math.round(1.50 * FRAME_HZ));
      let musicStartSec = leadSilenceSec;
      for (let f = 0; f < nFrames - musicWinFrames; f++) {
        let avg = 0;
        for (let k = 0; k < musicWinFrames; k++) avg += envTotal[f + k];
        if (avg / musicWinFrames >= 0.16) {
          musicStartSec = +(f / FRAME_HZ).toFixed(2);
          break;
        }
      }

      let musicEndSec = +dur.toFixed(2);
      for (let f = nFrames - 1; f >= musicWinFrames; f--) {
        let avg = 0;
        for (let k = 0; k < musicWinFrames; k++) avg += envTotal[f - k];
        if (avg / musicWinFrames >= 0.12) {
          musicEndSec = +((f + 1) / FRAME_HZ).toFixed(2);
          break;
        }
      }

      return {
        frameHz: FRAME_HZ,
        actualDur: +dur.toFixed(2),
        envTotal,
        envVoice,
        envOnset,
        vadCurve,
        vadOnset,
        vadOffset,
        leadSilenceSec,
        musicStartSec,
        musicEndSec: Math.max(musicStartSec + 10, musicEndSec),
        activeSpanSec: Math.max(10, +(musicEndSec - musicStartSec).toFixed(2))
      };
    }

    async _extractDspEnvelope(blob) {
      if (!blob || blob.size < 40000 || blob.size > 24 * 1024 * 1024) return null;
      if (this.dspEnvelopeCache.has(blob)) {
        return this.dspEnvelopeCache.get(blob);
      }
      try {
        const cachedPcm = window._sharedLastDecodedPcm;
        let audioBuf = (cachedPcm && cachedPcm.blobSize === blob.size && cachedPcm.audioBuf && (Date.now() - cachedPcm.ts) < 25000)
          ? cachedPcm.audioBuf
          : null;
        if (!audioBuf) {
          const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          let decodeCtx = null;
          if (OfflineCtx) {
            decodeCtx = new OfflineCtx(1, 1, 44100);
          } else if (AudioCtx) {
            if (!window._lyricsAnalysisAudioCtx) {
              window._lyricsAnalysisAudioCtx = new AudioCtx({ latencyHint: 'playback' });
              if (window._lyricsAnalysisAudioCtx.state === 'running') {
                try { window._lyricsAnalysisAudioCtx.suspend().catch(() => {}); } catch (_) {}
              }
              if (typeof window.registerAudioContext === 'function') {
                window.registerAudioContext(window._lyricsAnalysisAudioCtx);
              }
            }
            decodeCtx = window._lyricsAnalysisAudioCtx;
          }
          if (!decodeCtx) return null;
          const ab = await blob.slice(0).arrayBuffer();
          audioBuf = await decodeCtx.decodeAudioData(ab.slice(0));
          if (audioBuf) {
            if (window._sharedLastDecodedPcmTimer) clearTimeout(window._sharedLastDecodedPcmTimer);
            window._sharedLastDecodedPcm = { blobSize: blob.size, audioBuf, ts: Date.now() };
            window._sharedLastDecodedPcmTimer = setTimeout(() => {
              if (window._sharedLastDecodedPcm && (Date.now() - window._sharedLastDecodedPcm.ts) >= 20000) {
                window._sharedLastDecodedPcm = null;
              }
            }, 22000);
          }
        }
        const env = this._computeEnvelopeFromAudioBuffer(audioBuf);
        if (env) this.dspEnvelopeCache.set(blob, env);
        return env;
      } catch (_) {
        return null;
      }
    }

    _scoreAlignmentOnEnvelope(lines, env, shiftSec, scale = 1.0) {
      if (!Array.isArray(lines) || lines.length === 0 || !env) return -999;
      const { frameHz, envTotal, envVoice, envOnset, musicStartSec, musicEndSec, actualDur } = env;
      const maxFrame = envTotal.length - 1;

      const sampleWindow = (arr, tStartSec, tEndSec) => {
        const f0 = Math.max(0, Math.min(maxFrame, Math.floor(tStartSec * frameHz)));
        const f1 = Math.max(f0, Math.min(maxFrame, Math.ceil(tEndSec * frameHz)));
        let sum = 0;
        let cnt = 0;
        for (let f = f0; f <= f1; f++) {
          sum += arr[f];
          cnt++;
        }
        return cnt > 0 ? (sum / cnt) : 0;
      };

      const sampleMaxWindow = (arr, tStartSec, tEndSec) => {
        if (!arr) return 0;
        const f0 = Math.max(0, Math.min(maxFrame, Math.floor(tStartSec * frameHz)));
        const f1 = Math.max(f0, Math.min(maxFrame, Math.ceil(tEndSec * frameHz)));
        let mx = 0;
        for (let f = f0; f <= f1; f++) {
          if (arr[f] > mx) mx = arr[f];
        }
        return mx;
      };

      const step = Math.max(1, Math.floor(lines.length / 65));
      let sungVoiceSum = 0;
      let onsetSum = 0;
      let onsetCount = 0;
      let checked = 0;
      let outOfBounds = 0;
      let deadAir = 0;

      for (let i = 0; i < lines.length; i += step) {
        const l = lines[i];
        const t = l.timeSec * scale + shiftSec;
        const tEnd = Math.min(actualDur - 0.1, t + 1.4);
        checked++;

        if (t < musicStartSec - 0.8 || t > musicEndSec + 0.5) {
          outOfBounds++;
        }
        if (t >= 0 && t < actualDur) {
          const eTot = sampleWindow(envTotal, t, tEnd);
          const eVoc = sampleWindow(envVoice, t, tEnd);
          const blended = 0.78 * eVoc + 0.22 * eTot;
          sungVoiceSum += blended;
          if (eTot < 0.055) deadAir++;
          const prevGapSec = i === 0 ? 1.5 : ((l.timeSec - (lines[i - 1].endTimeSec || lines[i - 1].timeSec)) * scale);
          if (prevGapSec >= 0.65 && t >= 0.7) {
            const eBefore = sampleWindow(envVoice, t - 0.75, t - 0.15);
            const eAfter = sampleWindow(envVoice, t, Math.min(actualDur - 0.1, t + 0.95));
            const peakOnset = envOnset ? sampleMaxWindow(envOnset, Math.max(0, t - 0.15), Math.min(actualDur - 0.05, t + 0.45)) : 0;
            onsetSum += (eAfter - eBefore) + 0.32 * peakOnset;
            onsetCount++;
          }
        } else {
          outOfBounds++;
          deadAir++;
        }
      }

      let gapVoiceSum = 0;
      let gapCount = 0;
      for (let i = 0; i < lines.length - 1; i++) {
        const endCur = Number(lines[i].endTimeSec || (lines[i].timeSec + 3.0));
        const gap = (lines[i + 1].timeSec - endCur) * scale;
        if (gap >= 2.5) {
          const mid = ((endCur + lines[i + 1].timeSec) * 0.5) * scale + shiftSec;
          if (mid >= musicStartSec && mid <= musicEndSec - 0.8) {
            gapVoiceSum += sampleWindow(envVoice, mid - 0.9, mid + 0.9);
            gapCount++;
          }
        }
      }

      const sungAvg = checked > 0 ? (sungVoiceSum / checked) : 0;
      const onsetAvg = onsetCount > 0 ? (onsetSum / onsetCount) : 0;
      const gapAvg = gapCount > 0 ? (gapVoiceSum / gapCount) : (sungAvg * 0.5);
      const oobFrac = checked > 0 ? (outOfBounds / checked) : 0;
      const deadFrac = checked > 0 ? (deadAir / checked) : 0;
      const shiftPrior = Math.abs(shiftSec) < 0.65 ? 0 : Math.min(0.085, Math.abs(shiftSec) * 0.0011);

      return sungAvg + 0.40 * onsetAvg - 0.42 * gapAvg - 2.4 * oobFrac - 1.2 * deadFrac - shiftPrior;
    }

    _computeDspAlignment(parsedLines, declaredDur, env) {
      if (!Array.isArray(parsedLines) || parsedLines.length < 3 || !env) {
        return {
          shiftSec: 0,
          scale: 1.0,
          score: 0,
          scoreZero: 0,
          margin: 0,
          isVerifiedLock: false,
          usedElasticWarp: false,
          elasticSpreadSec: 0,
          lines: parsedLines
        };
      }

      const frameHz = env.frameHz || 10;
      const actualDur = Number(env.actualDur) || 0;
      let vadCurve = env.vadCurve;
      let vadOnset = env.vadOnset;
      let vadOffset = env.vadOffset;

      // Respaldo compatible si un env externo solo trae envVoice/envOnset (sintetiza curvas Vocal-VAD)
      if (!vadCurve || !vadOnset || !vadOffset || vadCurve.length < 25) {
        const srcVoice = env.envVoice;
        if (!srcVoice || srcVoice.length < 25) {
          const obj0 = this._scoreAlignmentOnEnvelope(parsedLines, env, 0, 1.0);
          return {
            shiftSec: 0,
            scale: 1.0,
            score: obj0,
            scoreZero: obj0,
            margin: 0,
            isVerifiedLock: false,
            usedElasticWarp: false,
            elasticSpreadSec: 0,
            lines: parsedLines.map(l => ({ ...l, elasticOffsetSec: 0 }))
          };
        }
        const nSrc = srcVoice.length;
        vadCurve = srcVoice;
        vadOnset = env.envOnset && env.envOnset.length === nSrc ? env.envOnset : new Float32Array(nSrc);
        vadOffset = new Float32Array(nSrc);
        const needOn = !(env.envOnset && env.envOnset.length === nSrc);
        for (let f = 1; f < nSrc; f++) {
          const diff = srcVoice[f] - srcVoice[f - 1];
          if (needOn && diff > 0) vadOnset[f] = Math.min(1, diff * 1.4);
          if (diff < 0) vadOffset[f] = Math.min(1, -diff * 1.4);
        }
      }

      const nAudio = vadCurve.length;
      const firstVocalSec = Number(parsedLines[0].timeSec) || 0;
      let lastLineEndSec = firstVocalSec + 4;
      for (let i = 0; i < parsedLines.length; i++) {
        const e = Number(parsedLines[i].endTimeSec) || (Number(parsedLines[i].timeSec || 0) + 3.2);
        if (e > lastLineEndSec) lastLineEndSec = e;
      }
      const midTimeSec = 0.5 * (firstVocalSec + lastLineEndSec);
      const pulseHalfF = Math.max(3, Math.round(0.50 * frameHz));
      const pulseDen = pulseHalfF + 0.8;
      const minOverlapFrames = Math.max(30, Math.round(4.0 * frameHz));

      // Sumas prefijas O(N) sobre el audio para scoring O(1) de ventanas locales y Viterbi rápido
      const prefVad = new Float64Array(nAudio + 1);
      const prefVad2 = new Float64Array(nAudio + 1);
      const prefOn = new Float64Array(nAudio + 1);
      const prefOn2 = new Float64Array(nAudio + 1);
      const prefOff = new Float64Array(nAudio + 1);
      const prefOff2 = new Float64Array(nAudio + 1);
      for (let f = 0; f < nAudio; f++) {
        const av = vadCurve[f];
        const ao = vadOnset[f];
        const af = vadOffset[f];
        prefVad[f + 1] = prefVad[f] + av;
        prefVad2[f + 1] = prefVad2[f] + av * av;
        prefOn[f + 1] = prefOn[f] + ao;
        prefOn2[f + 1] = prefOn2[f] + ao * ao;
        prefOff[f + 1] = prefOff[f] + af;
        prefOff2[f + 1] = prefOff2[f] + af * af;
      }
      const meanVadSpan = (t0Sec, t1Sec) => {
        const f0 = Math.max(0, Math.min(nAudio, Math.floor(t0Sec * frameHz)));
        const f1 = Math.max(f0, Math.min(nAudio, Math.ceil(t1Sec * frameHz)));
        return f1 > f0 ? (prefVad[f1] - prefVad[f0]) / (f1 - f0) : 0;
      };
      const sampleSmooth = (arr, tSec) => {
        const f = Math.round(tSec * frameHz);
        if (f < 0 || f >= nAudio) return 0;
        const l = arr[Math.max(0, f - 1)];
        const c = arr[f];
        const r = arr[Math.min(nAudio - 1, f + 1)];
        return 0.25 * l + 0.50 * c + 0.25 * r;
      };

      // Construir plantilla binaria + pulsos de ataque/cierre de fraseo desde cualquier lista de líneas
      const buildTemplateFromLines = (srcLines, scale = 1.0) => {
        let maxEnd = 4;
        for (let i = 0; i < srcLines.length; i++) {
          const e = (Number(srcLines[i].endTimeSec) || (Number(srcLines[i].timeSec || 0) + 3.2)) * scale;
          if (e > maxEnd) maxEnd = e;
        }
        const tplLen = Math.max(Math.round(3 * frameHz), Math.min(nAudio + Math.round(60 * frameHz), Math.ceil((maxEnd + 4.0) * frameHz)));
        const tVad = new Float32Array(tplLen);
        const tOn = new Float32Array(tplLen);
        const tOff = new Float32Array(tplLen);
        let vocalFrameTotal = 0;

        for (let i = 0; i < srcLines.length; i++) {
          const l = srcLines[i];
          const sSec = Math.max(0, Number(l.timeSec || 0) * scale);
          const eSecRaw = Math.max(sSec + 0.4, Number(l.endTimeSec || (Number(l.timeSec || 0) + 3.2)) * scale);
          const nextSec = (i + 1 < srcLines.length) ? (Number(srcLines[i + 1].timeSec || 0) * scale) : (eSecRaw + 5.0);
          const eSec = Math.max(sSec + 0.35, Math.min(eSecRaw, nextSec - 0.05));

          const sF = Math.max(0, Math.min(tplLen - 1, Math.round(sSec * frameHz)));
          const eF = Math.max(sF, Math.min(tplLen - 1, Math.round(eSec * frameHz)));
          for (let f = sF; f <= eF; f++) {
            if (tVad[f] === 0) vocalFrameTotal++;
            tVad[f] = 1.0;
          }

          const prevEnd = i === 0 ? 0 : (Number(srcLines[i - 1].endTimeSec || (Number(srcLines[i - 1].timeSec || 0) + 3.0)) * scale);
          const gapBefore = i === 0 ? Math.max(1.8, sSec) : Math.max(0, sSec - prevEnd);
          const onWeight = gapBefore >= 1.8 ? 1.35 : (gapBefore >= 0.70 ? 1.05 : 0.55);
          for (let df = -pulseHalfF; df <= pulseHalfF; df++) {
            const idx = sF + df;
            if (idx >= 0 && idx < tplLen) {
              const w = onWeight * (1.0 - Math.abs(df) / pulseDen);
              if (w > tOn[idx]) tOn[idx] = w;
            }
          }

          const gapAfter = Math.max(0, nextSec - eSec);
          if (gapAfter >= 0.65 || i === srcLines.length - 1) {
            const offWeight = gapAfter >= 1.8 ? 1.25 : 0.90;
            for (let df = -pulseHalfF; df <= pulseHalfF; df++) {
              const idx = eF + df;
              if (idx >= 0 && idx < tplLen) {
                const w = offWeight * (1.0 - Math.abs(df) / pulseDen);
                if (w > tOff[idx]) tOff[idx] = w;
              }
            }
          }
        }
        return { tplLen, tVad, tOn, tOff, vocalFrameTotal: Math.max(1, vocalFrameTotal) };
      };

      const tpl1 = buildTemplateFromLines(parsedLines, 1.0);

      // Estimar suelo instrumental adaptativo (percentil 20 de vadCurve en O(N)) y actividad vocal real
      const vadHist = new Int32Array(51);
      for (let f = 0; f < nAudio; f++) {
        const bin = Math.max(0, Math.min(50, Math.floor(vadCurve[f] * 50)));
        vadHist[bin]++;
      }
      const p20Target = Math.floor(nAudio * 0.20);
      let vadFloor = 0.20;
      let histAcc = 0;
      for (let b = 0; b <= 50; b++) {
        histAcc += vadHist[b];
        if (histAcc >= p20Target) {
          vadFloor = Math.max(0.08, Math.min(0.28, (b + 0.5) / 50));
          break;
        }
      }
      const vocActiveThresh = Math.max(0.35, Math.min(0.46, vadFloor + 0.14));
      const prefVocActive = new Float64Array(nAudio + 1);
      for (let f = 0; f < nAudio; f++) {
        prefVocActive[f + 1] = prefVocActive[f] + (vadCurve[f] >= vocActiveThresh ? 1 : 0);
      }

      // Detectar primera entrada vocal sostenida en el audio real (protección anti-alias contra saltos de estrofa,
      // capturando tanto voces suaves ~0.38 sobre intro ~0.23 como entradas potentes >=0.52)
      let firstAudioVocalSec = 0;
      const fastVocF = Math.max(4, Math.round(0.45 * frameHz));
      const softVocF = Math.max(10, Math.round(1.10 * frameHz));
      for (let f = 0; f < nAudio - softVocF; f++) {
        const fastAvg = (prefVad[f + fastVocF] - prefVad[f]) / fastVocF;
        if (fastAvg >= 0.52) {
          firstAudioVocalSec = f / frameHz;
          break;
        }
        const softAvg = (prefVad[f + softVocF] - prefVad[f]) / softVocF;
        const softActiveFrac = (prefVocActive[f + softVocF] - prefVocActive[f]) / softVocF;
        if (softAvg >= vocActiveThresh && softActiveFrac >= 0.65) {
          firstAudioVocalSec = f / frameHz;
          break;
        }
      }
      const fFirstAudioVoc = Math.max(0, Math.min(nAudio, Math.round(firstAudioVocalSec * frameHz)));

      // Correlación de Pearson normalizada de media cero sobre la ventana solapada + guardia anti-alias pre-vocal
      // (Una intro instrumental de +11s tiene actividad vocal ~0 -> penalización 0; saltar Estrofa 1 -> penalización fuerte)
      const evalTemplateAtShift = (tpl, shiftSec, tplFirstVocalSec = firstVocalSec) => {
        const shiftF = shiftSec * frameHz;
        const intShift = Math.floor(shiftF);
        const frac = shiftF - intShift;
        const useLerp = frac > 1e-4 && frac < 0.9999;

        const maxAudioIdx = useLerp ? (nAudio - 2) : (nAudio - 1);
        const iStart = Math.max(0, -intShift);
        const iEnd = Math.min(tpl.tplLen - 1, maxAudioIdx - intShift);
        const overlapN = iEnd - iStart + 1;
        if (overlapN < minOverlapFrames) return -999;

        const { tVad, tOn, tOff, tplLen, vocalFrameTotal } = tpl;
        let oobVocal = 0;
        for (let i = 0; i < iStart; i++) if (tVad[i] > 0.5) oobVocal++;
        for (let i = iEnd + 1; i < tplLen; i++) if (tVad[i] > 0.5) oobVocal++;
        const oobFrac = oobVocal / vocalFrameTotal;
        if (oobFrac > 0.35) return -999;

        let sAV = 0, sTV = 0, sAV2 = 0, sTV2 = 0, sAVTV = 0;
        let sAO = 0, sTO = 0, sAO2 = 0, sTO2 = 0, sAOTO = 0;
        let sAF = 0, sTF = 0, sAF2 = 0, sTF2 = 0, sAFTF = 0;

        if (!useLerp) {
          const a0 = iStart + intShift;
          const a1 = iEnd + intShift + 1;
          sAV = prefVad[a1] - prefVad[a0];
          sAV2 = prefVad2[a1] - prefVad2[a0];
          sAO = prefOn[a1] - prefOn[a0];
          sAO2 = prefOn2[a1] - prefOn2[a0];
          sAF = prefOff[a1] - prefOff[a0];
          sAF2 = prefOff2[a1] - prefOff2[a0];
          for (let i = iStart; i <= iEnd; i++) {
            const ai = i + intShift;
            const tv = tVad[i];
            const to = tOn[i];
            const tf = tOff[i];
            sTV += tv; sTV2 += tv * tv; sAVTV += vadCurve[ai] * tv;
            sTO += to; sTO2 += to * to; sAOTO += vadOnset[ai] * to;
            sTF += tf; sTF2 += tf * tf; sAFTF += vadOffset[ai] * tf;
          }
        } else {
          const w0 = 1.0 - frac;
          const w1 = frac;
          for (let i = iStart; i <= iEnd; i++) {
            const ai = i + intShift;
            const av = w0 * vadCurve[ai] + w1 * vadCurve[ai + 1];
            const tv = tVad[i];
            sAV += av; sTV += tv; sAV2 += av * av; sTV2 += tv * tv; sAVTV += av * tv;

            const ao = w0 * vadOnset[ai] + w1 * vadOnset[ai + 1];
            const to = tOn[i];
            sAO += ao; sTO += to; sAO2 += ao * ao; sTO2 += to * to; sAOTO += ao * to;

            const af = w0 * vadOffset[ai] + w1 * vadOffset[ai + 1];
            const tf = tOff[i];
            sAF += af; sTF += tf; sAF2 += af * af; sTF2 += tf * tf; sAFTF += af * tf;
          }
        }

        const pearson = (sX, sY, sX2, sY2, sXY) => {
          const varX = sX2 - (sX * sX) / overlapN;
          const varY = sY2 - (sY * sY) / overlapN;
          if (varX <= 1e-7 || varY <= 1e-7) return 0;
          return (sXY - (sX * sY) / overlapN) / Math.sqrt(varX * varY);
        };

        const rVad = pearson(sAV, sTV, sAV2, sTV2, sAVTV);
        const rOn = pearson(sAO, sTO, sAO2, sTO2, sAOTO);
        const rOff = pearson(sAF, sTF, sAF2, sTF2, sAFTF);

        let skippedPreVocalPen = 0;
        const firstLineAudioSec = tplFirstVocalSec + shiftSec;
        if (firstLineAudioSec > firstAudioVocalSec + 1.8) {
          const fLine0 = Math.max(fFirstAudioVoc, Math.min(nAudio, Math.round(firstLineAudioSec * frameHz)));
          const skippedActiveSec = Math.max(0, (prefVocActive[fLine0] - prefVocActive[fFirstAudioVoc]) / frameHz);
          const spanSkippedSec = Math.max(1.0, (fLine0 - fFirstAudioVoc) / frameHz);
          if (skippedActiveSec > 1.8 && (skippedActiveSec / spanSkippedSec) > 0.28) {
            skippedPreVocalPen = Math.min(0.60, 0.085 * (skippedActiveSec - 1.5));
          }
        }
        let preIntroDeadPen = 0;
        if (firstAudioVocalSec >= 3.0 && firstLineAudioSec < firstAudioVocalSec - 2.2) {
          const cutAudioSec = firstAudioVocalSec - 0.8;
          const fCutTpl = Math.min(tplLen, Math.max(0, Math.round((cutAudioSec - shiftSec) * frameHz)));
          let deadIntroFrames = 0;
          for (let i = Math.max(0, iStart); i < fCutTpl; i++) {
            if (tVad[i] > 0.5) deadIntroFrames++;
          }
          const deadIntroSec = deadIntroFrames / frameHz;
          if (deadIntroSec > 1.8) {
            preIntroDeadPen = Math.min(0.65, 0.11 * (deadIntroSec - 1.5));
          }
        }

        return (0.54 * rVad) + (0.32 * rOn) + (0.14 * rOff) - (1.50 * oobFrac) - skippedPreVocalPen - preIntroDeadPen;
      };

      // =========================================================================
      // ETAPA 1: ANCLAJE MACRO GLOBAL + DERIVA DE TEMPO (INTERCEPTO CERO Y PIVOTADO)
      // =========================================================================
      const scoreZero = evalTemplateAtShift(tpl1, 0, firstVocalSec);
      const minShift = -Math.min(45, Math.max(10, lastLineEndSec * 0.35));
      const maxShift = Math.max(20, Math.min(95, actualDur - firstVocalSec - 10));

      const coarseSamples = [];
      const peaks = [{ shift: 0, score: scoreZero }];
      const considerPeak = (sh, scVal) => {
        if (scVal <= -100) return;
        const nearIdx = peaks.findIndex(p => Math.abs(p.shift - sh) < 2.0);
        if (nearIdx !== -1) {
          if (scVal > peaks[nearIdx].score) {
            peaks[nearIdx] = { shift: sh, score: scVal };
            peaks.sort((a, b) => b.score - a.score);
          }
          return;
        }
        if (peaks.length < 6) {
          peaks.push({ shift: sh, score: scVal });
          peaks.sort((a, b) => b.score - a.score);
        } else if (scVal > peaks[peaks.length - 1].score) {
          peaks[peaks.length - 1] = { shift: sh, score: scVal };
          peaks.sort((a, b) => b.score - a.score);
        }
      };

      for (let s = Math.ceil(minShift * 5) / 5; s <= maxShift; s += 0.20) {
        const sRound = +s.toFixed(2);
        const sc = evalTemplateAtShift(tpl1, sRound, firstVocalSec);
        coarseSamples.push({ s: sRound, sc });
        considerPeak(sRound, sc);
      }
      if (env.leadSilenceSec >= 0.3 && env.leadSilenceSec <= maxShift) {
        const ls = +env.leadSilenceSec.toFixed(2);
        considerPeak(ls, evalTemplateAtShift(tpl1, ls, firstVocalSec));
      }

      let bestShift = 0;
      let bestScale = 1.0;
      let bestScore = scoreZero;
      for (const pk of peaks.slice(0, 3)) {
        for (let ds = -0.45; ds <= 0.451; ds += 0.05) {
          const candS = +(pk.shift + ds).toFixed(2);
          if (candS < minShift || candS > maxShift) continue;
          const sc = evalTemplateAtShift(tpl1, candS, firstVocalSec);
          if (sc > bestScore) {
            bestScore = sc;
            bestShift = candS;
          }
        }
      }

      const computeMarginAround = (targetShift, targetScore) => {
        let secondBest = -1;
        for (let i = 0; i < coarseSamples.length; i++) {
          const item = coarseSamples[i];
          if (Math.abs(item.s - targetShift) >= 2.5 && item.sc > secondBest) {
            secondBest = item.sc;
          }
        }
        return secondBest > -1 ? (targetScore - secondBest) : 0;
      };

      let margin = computeMarginAround(bestShift, bestScore);

      // Comprobación siempre activa de deriva de tempo: prueba intercepto cero (0s) Y pivote en midTimeSec sobre los picos
      if (parsedLines.length >= 8) {
        let bestTempoScore = bestScore;
        let chosenTempoScale = 1.0;
        let chosenTempoShift = bestShift;
        for (let scRate = 0.95; scRate <= 1.0501; scRate += 0.01) {
          if (Math.abs(scRate - 1.0) < 0.008) continue;
          const tplS = buildTemplateFromLines(parsedLines, scRate);
          const pivotComp = midTimeSec * (1.0 - scRate);
          const centers = [0, bestShift + pivotComp];
          if (peaks.length >= 2 && Math.abs(peaks[1].shift - bestShift) >= 3.0) {
            centers.push(peaks[1].shift + pivotComp);
          }
          for (const centerS of centers) {
            for (let ds = -2.0; ds <= 2.01; ds += 0.25) {
              const candS = +(centerS + ds).toFixed(2);
              const tSc = evalTemplateAtShift(tplS, candS, firstVocalSec * scRate);
              if (tSc > bestTempoScore) {
                bestTempoScore = tSc;
                chosenTempoScale = +scRate.toFixed(3);
                chosenTempoShift = candS;
              }
            }
          }
        }
        // Refinamiento fino de tempo (±0.006 paso 0.002) si mostró mejora clara
        if (bestTempoScore > bestScore + 0.016 && Math.abs(chosenTempoScale - 1.0) >= 0.008) {
          const baseScale = chosenTempoScale;
          const baseSh = chosenTempoShift;
          for (let dr = -0.006; dr <= 0.0061; dr += 0.002) {
            const scRate = +(baseScale + dr).toFixed(3);
            if (Math.abs(scRate - 1.0) < 0.005 || scRate < 0.93 || scRate > 1.07) continue;
            const tplS = buildTemplateFromLines(parsedLines, scRate);
            const pivotAdj = midTimeSec * (baseScale - scRate);
            const fineCenters = Math.abs(baseSh) < 1.5 ? [baseSh, baseSh + pivotAdj] : [baseSh + pivotAdj];
            for (const fCen of fineCenters) {
              for (let ds = -0.45; ds <= 0.451; ds += 0.10) {
                const candS = +(fCen + ds).toFixed(2);
                const tSc = evalTemplateAtShift(tplS, candS, firstVocalSec * scRate);
                if (tSc > bestTempoScore) {
                  bestTempoScore = tSc;
                  chosenTempoScale = scRate;
                  chosenTempoShift = candS;
                }
              }
            }
          }
          if (bestTempoScore > bestScore + 0.024 && Math.abs(chosenTempoScale - 1.0) >= 0.006) {
            bestScore = bestTempoScore;
            bestScale = chosenTempoScale;
            bestShift = chosenTempoShift;
            margin = Math.max(margin, bestTempoScore - scoreZero);
          }
        }
      }

      // =========================================================================
      // GUARDIA ESTRICTA ANTI-ALUCINACIÓN (1-2 GDL RÍGIDOS, CERO SOBREAJUSTE CIEGO)
      // Una envolvente energética sin reconocimiento de texto NO debe deformar
      // bloques/líneas libremente. Aquí solo se aprueba ajuste rígido cuando
      // existe un pico global inequívoco y unimodal consistente en toda la pista;
      // de lo contrario se respeta la sincronización original intacta.
      // =========================================================================
      const getSecondPeakScore = (targetShift) => {
        let secondBest = -1;
        for (let i = 0; i < coarseSamples.length; i++) {
          const item = coarseSamples[i];
          if (Math.abs(item.s - targetShift) >= 2.5 && item.sc > secondBest) {
            secondBest = item.sc;
          }
        }
        return secondBest;
      };

      const secondPeakBest = getSecondPeakScore(bestShift);
      const effectiveMargin = secondPeakBest > -1 ? Math.max(0, bestScore - secondPeakBest) : margin;
      const isBimodalSplit = secondPeakBest > 0.14 && secondPeakBest >= bestScore * 0.78;

      // Comprobación de consistencia estructural entre tercios:
      // Si el principio y el final divergen significativamente, evitar alterar el LRC original.
      let hasHalfSplitMismatch = false;
      if (parsedLines.length >= 8 && bestScore >= 0.25 && !isBimodalSplit) {
        const evalSliceAtShift = (tplH, fStart, fEnd, shSec) => {
          if (!tplH) return -1;
          const { tVad, tOn, tOff } = tplH;
          const shiftF = shSec * frameHz;
          const iLo = Math.max(fStart, Math.ceil(-shiftF));
          const iHi = Math.min(fEnd, Math.floor(nAudio - 1.001 - shiftF));
          const nOv = iHi - iLo;
          if (nOv < Math.round(5 * frameHz)) return -1;
          let sAV = 0, sTV = 0, sAV2 = 0, sTV2 = 0, sAVTV = 0;
          let sAO = 0, sTO = 0, sAO2 = 0, sTO2 = 0, sAOTO = 0;
          let sAF = 0, sTF = 0, sAF2 = 0, sTF2 = 0, sAFTF = 0;
          for (let i = iLo; i < iHi; i++) {
            const afPos = i + shiftF;
            const ai = Math.floor(afPos);
            const w1 = afPos - ai;
            const w0 = 1.0 - w1;
            const av = w0 * vadCurve[ai] + w1 * vadCurve[ai + 1];
            const tv = tVad[i];
            sAV += av; sTV += tv; sAV2 += av * av; sTV2 += tv * tv; sAVTV += av * tv;
            const ao = w0 * vadOnset[ai] + w1 * vadOnset[ai + 1];
            const to = tOn[i];
            sAO += ao; sTO += to; sAO2 += ao * ao; sTO2 += to * to; sAOTO += ao * to;
            const af = w0 * vadOffset[ai] + w1 * vadOffset[ai + 1];
            const tf = tOff[i];
            sAF += af; sTF += tf; sAF2 += af * af; sTF2 += tf * tf; sAFTF += af * tf;
          }
          const pear = (sX, sY, sX2, sY2, sXY) => {
            const vx = sX2 - (sX * sX) / nOv;
            const vy = sY2 - (sY * sY) / nOv;
            if (vx <= 1e-7 || vy <= 1e-7) return 0;
            return (sXY - (sX * sY) / nOv) / Math.sqrt(vx * vy);
          };
          return (0.54 * pear(sAV, sTV, sAV2, sTV2, sAVTV))
            + (0.32 * pear(sAO, sTO, sAO2, sTO2, sAOTO))
            + (0.14 * pear(sAF, sTF, sAF2, sTF2, sAFTF));
        };
        const makeThird = (loFrac, hiFrac) => {
          const i0 = Math.max(0, Math.min(parsedLines.length - 4, Math.floor(parsedLines.length * loFrac)));
          const i1 = Math.max(i0 + 4, Math.min(parsedLines.length, Math.ceil(parsedLines.length * hiFrac)));
          const sub = parsedLines.slice(i0, i1);
          const tplH = buildTemplateFromLines(sub, bestScale);
          const fLo = Math.max(0, Math.floor((Number(sub[0].timeSec || 0) * bestScale - 0.5) * frameHz));
          const fHi = Math.min(tplH.tplLen, Math.ceil((Number(sub[sub.length - 1].endTimeSec || (Number(sub[sub.length - 1].timeSec || 0) + 3.0)) * bestScale + 0.5) * frameHz));
          const cGlobal = evalSliceAtShift(tplH, fLo, fHi, bestShift);
          return { tplH, fLo, fHi, cGlobal, bestSc: cGlobal, bestSh: bestShift };
        };
        const thirds = [
          makeThird(0.0, 0.38),
          makeThird(0.31, 0.69),
          makeThird(0.62, 1.0)
        ];

        if (thirds.some(t => t.cGlobal < 0.14)) {
          hasHalfSplitMismatch = true;
        } else {
          for (const th of thirds) {
            for (let ds = -14.0; ds <= 14.01; ds += 0.5) {
              const sh = +(bestShift + ds).toFixed(2);
              const sc = evalSliceAtShift(th.tplH, th.fLo, th.fHi, sh);
              if (sc > th.bestSc) { th.bestSc = sc; th.bestSh = sh; }
            }
          }
          const strongDivergentThird = thirds.some(
            (th) => Math.abs(th.bestSh - bestShift) >= 1.8 && th.bestSc >= 0.20 && (th.bestSc - th.cGlobal) >= 0.045
          );
          let maxShiftDiff = 0;
          for (let a = 0; a < thirds.length; a++) {
            for (let b = a + 1; b < thirds.length; b++) {
              const d = Math.abs(thirds[a].bestSh - thirds[b].bestSh);
              if (d > maxShiftDiff) maxShiftDiff = d;
            }
          }
          const avgGlobal = thirds.reduce((s, t) => s + t.cGlobal, 0) / thirds.length;
          const avgSplit = thirds.reduce((s, t) => s + t.bestSc, 0) / thirds.length;
          if (strongDivergentThird || (maxShiftDiff >= 1.8 && (avgSplit - avgGlobal) >= 0.06)) {
            hasHalfSplitMismatch = true;
          }
        }
      }

      const isVerifiedLock = Boolean(
        !isBimodalSplit && !hasHalfSplitMismatch && (
          (bestScore >= 0.28 && effectiveMargin >= 0.080) ||
          (bestScore >= 0.34 && effectiveMargin >= 0.055)
        )
      );

      // Si no hay bloqueo global inequívoco, NO alterar la letra original bajo ningún concepto
      let finalShift = bestShift;
      let finalScale = bestScale;
      let finalScore = bestScore;
      let finalMargin = effectiveMargin;

      if (!isVerifiedLock) {
        finalShift = 0;
        finalScale = 1.0;
        finalScore = scoreZero;
        finalMargin = computeMarginAround(0, scoreZero);
      } else if (finalScale === 1.0 && Math.abs(finalShift) < 0.14) {
        finalShift = 0;
      }

      const aligned = parsedLines.map((origLine, idx) => {
        const origT = Number(origLine.timeSec || 0);
        const origEnd = Number(origLine.endTimeSec || (origT + 3.2));
        const rawT = Number.isFinite(Number(origLine._rawLrcTimeSec)) ? Number(origLine._rawLrcTimeSec) : origT;
        const rawEnd = Number.isFinite(Number(origLine._rawLrcEndTimeSec)) ? Number(origLine._rawLrcEndTimeSec) : origEnd;

        let newT = isVerifiedLock ? Math.max(0, +(origT * finalScale + finalShift).toFixed(2)) : origT;
        let newEnd = isVerifiedLock ? Math.max(newT + 0.4, +(origEnd * finalScale + finalShift).toFixed(2)) : origEnd;

        // Micro-ajuste suave ±0.18s solo en bloqueo verificado tras pausas reales >= 1.2s
        if (isVerifiedLock) {
          const prevOrigEnd = idx === 0 ? 0 : Number(parsedLines[idx - 1].endTimeSec || (Number(parsedLines[idx - 1].timeSec || 0) + 3.0));
          const gapBefore = idx === 0 ? newT : (origT - prevOrigEnd) * finalScale;
          if (gapBefore >= 1.20 && newT >= 0.35 && newT < actualDur - 0.5) {
            const centerF = Math.round(newT * frameHz);
            const curOn = (centerF >= 0 && centerF < nAudio) ? vadOnset[centerF] : 0;
            const winF = Math.max(2, Math.round(0.18 * frameHz));
            let peakF = centerF;
            let peakOn = curOn;
            for (let df = -winF; df <= winF; df++) {
              const f = centerF + df;
              if (f >= 0 && f < nAudio && vadOnset[f] > peakOn) {
                peakOn = vadOnset[f];
                peakF = f;
              }
            }
            if (peakF !== centerF && peakOn >= 0.26 && peakOn >= curOn * 1.40) {
              const microDelta = Math.max(-0.18, Math.min(0.18, +((peakF / frameHz) - newT).toFixed(2)));
              newT = Math.max(0, +(newT + microDelta).toFixed(2));
              if (newEnd < newT + 0.45) newEnd = +(newT + 0.45).toFixed(2);
            }
          }
        }

        const out = {
          timeSec: newT,
          endTimeSec: newEnd,
          text: origLine.text,
          elasticOffsetSec: 0,
          _rawLrcTimeSec: rawT,
          _rawLrcEndTimeSec: rawEnd
        };
        if (origLine.hasNativeWordTiming) out.hasNativeWordTiming = true;
        if (origLine.translations && typeof origLine.translations === 'object') {
          out.translations = { ...origLine.translations };
        }
        if (origLine.translatedText) out.translatedText = origLine.translatedText;
        if (Array.isArray(origLine.words)) {
          const origSpan = Math.max(0.25, origEnd - origT);
          const newSpan = Math.max(0.25, newEnd - newT);
          const spanRatio = Math.max(0.65, Math.min(1.45, newSpan / origSpan));
          out.words = origLine.words.map((w, wi) => {
            const wStart = Number(w.timeSec ?? origT);
            const nextW = origLine.words[wi + 1];
            const wEnd = Number.isFinite(Number(w.endSec))
              ? Number(w.endSec)
              : (nextW && Number.isFinite(Number(nextW.timeSec)) ? Number(nextW.timeSec) : origEnd);
            const mappedStart = isVerifiedLock
              ? Math.max(0, +(newT + (wStart - origT) * spanRatio).toFixed(3))
              : +wStart.toFixed(3);
            const mappedEnd = isVerifiedLock
              ? Math.max(mappedStart + 0.06, +(newT + (wEnd - origT) * spanRatio).toFixed(3))
              : +Math.max(mappedStart + 0.06, wEnd).toFixed(3);
            return {
              timeSec: mappedStart,
              endSec: mappedEnd,
              text: w.text
            };
          });
        }
        return out;
      });

      for (let i = 1; i < aligned.length; i++) {
        if (aligned[i].timeSec < aligned[i - 1].timeSec + 0.15) {
          aligned[i].timeSec = +(aligned[i - 1].timeSec + 0.15).toFixed(2);
        }
        if (aligned[i - 1].endTimeSec > aligned[i].timeSec - 0.04) {
          aligned[i - 1].endTimeSec = +Math.max(aligned[i - 1].timeSec + 0.35, aligned[i].timeSec - 0.04).toFixed(2);
        }
      }

      return {
        shiftSec: +finalShift.toFixed(2),
        scale: finalScale,
        score: +finalScore.toFixed(4),
        scoreZero: +scoreZero.toFixed(4),
        margin: +finalMargin.toFixed(4),
        isVerifiedLock,
        usedElasticWarp: false,
        elasticSpreadSec: 0,
        lines: aligned
      };
    }

    async _precomputePreviewEnvelope(previewUrl) {
      if (!previewUrl || !/^https?:\/\//i.test(previewUrl)) return null;
      if (this.previewEnvCache.has(previewUrl)) return this.previewEnvCache.get(previewUrl);
      const task = (async () => {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 3500);
          const resp = await fetch(previewUrl, { mode: 'cors', signal: ctrl.signal });
          clearTimeout(tid);
          if (!resp.ok) return null;
          const ab = await resp.arrayBuffer();
          if (!ab || ab.byteLength < 10000) return null;
          const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          let decodeCtx = null;
          if (OfflineCtx) {
            decodeCtx = new OfflineCtx(1, 1, 44100);
          } else if (AudioCtx) {
            if (!window._lyricsAnalysisAudioCtx) {
              window._lyricsAnalysisAudioCtx = new AudioCtx({ latencyHint: 'playback' });
              if (window._lyricsAnalysisAudioCtx.state === 'running') {
                try { window._lyricsAnalysisAudioCtx.suspend().catch(() => {}); } catch (_) {}
              }
              if (typeof window.registerAudioContext === 'function') {
                window.registerAudioContext(window._lyricsAnalysisAudioCtx);
              }
            }
            decodeCtx = window._lyricsAnalysisAudioCtx;
          }
          if (!decodeCtx) return null;
          const audioBuf = await decodeCtx.decodeAudioData(ab.slice(0));
          return this._computeEnvelopeFromAudioBuffer(audioBuf);
        } catch (_) {
          return null;
        }
      })();
      this.previewEnvCache.set(previewUrl, task);
      const res = await task;
      if (!res) this.previewEnvCache.delete(previewUrl);
      return res;
    }

    _correlatePreviewEnvelopes(prevEnv, fullEnv) {
      if (!prevEnv || !fullEnv || !prevEnv.envTotal || !fullEnv.envTotal) return null;
      const P_all = prevEnv.envTotal;
      const F = fullEnv.envTotal;
      const fHz = fullEnv.frameHz || 10;
      const trimPad = Math.max(6, Math.round(0.8 * fHz));
      const minWin = Math.max(25, Math.round(3.0 * fHz));
      const maxWin = Math.max(120, Math.round(20.0 * fHz));
      const trimStart = Math.min(trimPad, Math.floor(P_all.length * 0.1));
      const trimEnd = Math.max(trimStart + minWin, P_all.length - trimPad);
      const M = Math.min(maxWin, trimEnd - trimStart);
      if (M < minWin || F.length <= M + 5) return null;

      let sumP = 0;
      for (let i = 0; i < M; i++) sumP += P_all[trimStart + i];
      const meanP = sumP / M;
      let normP = 0;
      const P = new Float32Array(M);
      for (let i = 0; i < M; i++) {
        const d = P_all[trimStart + i] - meanP;
        P[i] = d;
        normP += d * d;
      }
      if (normP < 1e-4) return null;
      const sqrtNormP = Math.sqrt(normP);

      const corrAt = (startIdx) => {
        let sumF = 0;
        for (let i = 0; i < M; i++) sumF += F[startIdx + i];
        const meanF = sumF / M;
        let dot = 0;
        let normF = 0;
        for (let i = 0; i < M; i++) {
          const d = F[startIdx + i] - meanF;
          dot += d * P[i];
          normF += d * d;
        }
        if (normF < 1e-4) return -1;
        return dot / (sqrtNormP * Math.sqrt(normF));
      };

      const maxStart = F.length - M - 1;
      const coarseStep = Math.max(2, Math.round(0.20 * fHz));
      let bestFrame = 0;
      let bestR = -1;
      const scores = new Float32Array(maxStart + 1);
      for (let f = 0; f <= maxStart; f += coarseStep) {
        const r = corrAt(f);
        scores[f] = r;
        if (r > bestR) {
          bestR = r;
          bestFrame = f;
        }
      }
      const fineRad = coarseStep + 1;
      for (let df = -fineRad; df <= fineRad; df++) {
        const f = bestFrame + df;
        if (f >= 0 && f <= maxStart) {
          const r = corrAt(f);
          scores[f] = r;
          if (r > bestR) {
            bestR = r;
            bestFrame = f;
          }
        }
      }

      const sepFrames = Math.max(20, Math.round(2.5 * fHz));
      let secondR = -1;
      for (let f = 0; f <= maxStart; f += coarseStep) {
        if (Math.abs(f - bestFrame) >= sepFrames && scores[f] > secondR) {
          secondR = scores[f];
        }
      }

      const minGap = bestR >= 0.88 ? 0.015 : (bestR >= 0.72 ? 0.04 : 0.06);
      if (bestR >= 0.48 && ((bestR - secondR) >= minGap || bestR >= 0.90)) {
        let chosenFrame = bestFrame;
        if (bestR >= 0.90 && (bestR - secondR) < minGap) {
          for (let f = 0; f <= maxStart; f += coarseStep) {
            if (scores[f] >= bestR - 0.015) {
              chosenFrame = f;
              break;
            }
          }
        }
        const matchedTrimSec = chosenFrame / fullEnv.frameHz;
        const previewStartSec = Math.max(0, +(matchedTrimSec - (trimStart / prevEnv.frameHz)).toFixed(2));
        return { previewStartSec, confidence: +bestR.toFixed(3) };
      }
      return null;
    }

    async _correlatePreviewOffsetSec(previewUrl, fullTrackBlob) {
      if (!previewUrl || !fullTrackBlob) return null;
      const [prevEnv, fullEnv] = await Promise.all([
        this._precomputePreviewEnvelope(previewUrl),
        this._extractDspEnvelope(fullTrackBlob)
      ]);
      if (!prevEnv || !fullEnv) return null;
      return this._correlatePreviewEnvelopes(prevEnv, fullEnv);
    }

    _pickBestCandidateLines(candidates, targetDurationSec = 0, track = null, dspEnvelope = null) {
      const hasRealDur = Number.isFinite(targetDurationSec) && targetDurationSec > 38;
      const effTargetDur = hasRealDur ? targetDurationSec : 0;
      const key = track ? this._makeKey(track) : '';

      if (!Array.isArray(candidates) || candidates.length === 0) {
        if (key) {
          this.metaCache.set(key, { timingType: 'none', provider: '', attribution: null, isPlain: false, isDspAligned: false });
        }
        return [];
      }

      const scoredPool = [];
      for (const item of candidates) {
        if (!item) continue;
        const parsed = this._parseCandidateToLines(item, track);
        if (!Array.isArray(parsed) || parsed.length < 3) continue;
        const timingType = this._detectLinesTimingType(parsed, item.timingType);
        const meta = this._scoreCandidateItem(item, parsed, effTargetDur, track, timingType);
        if (meta.score <= -500) continue;
        const firstVocalLine = parsed.find(l => l.text && !/^[\(\[♪♫]/.test(l.text.trim())) || parsed[0];
        const firstLineTimeSec = firstVocalLine ? firstVocalLine.timeSec : parsed[0].timeSec;
        const itemDur = Number(item.duration) || Number(parsed._lrcLengthSec) || (parsed[parsed.length - 1].timeSec + 8);
        scoredPool.push({
          item,
          parsed,
          timingType,
          itemDur,
          firstLineTimeSec,
          titleMatched: meta.titleMatched,
          artistMatched: meta.artistMatched,
          textScore: meta.score,
          isBuiltInCustom: Boolean(item._isBuiltInCustom),
          isCaptionFallback: Boolean(item.isCaptionFallback)
        });
      }

      if (scoredPool.length === 0) {
        const withPlain = candidates.find(item => item && item.plainLyrics && String(item.plainLyrics).trim().length >= 20);
        if (withPlain && withPlain.plainLyrics) {
          const plainLines = this.buildFallbackSyncedLines(withPlain.plainLyrics, effTargetDur || 195, track);
          if (key) {
            this.metaCache.set(key, {
              timingType: plainLines.length > 0 ? 'plain' : 'none',
              provider: String(withPlain.provider || 'plain'),
              attribution: withPlain.attribution || null,
              isPlain: plainLines.length > 0,
              isDspAligned: false
            });
          }
          return plainLines;
        }
        if (key) {
          this.metaCache.set(key, { timingType: 'none', provider: '', attribution: null, isPlain: false, isDspAligned: false });
        }
        return [];
      }

      // Evitar que subtítulos automáticos de YouTube ganen si existe cualquier letra real sincronizada
      const nonCaptionPool = scoredPool.filter(c => !c.isCaptionFallback);
      const basePool = nonCaptionPool.length > 0 ? nonCaptionPool : scoredPool;
      const bothMatched = basePool.filter(c => c.titleMatched && c.artistMatched && c.textScore >= 40);
      const pool = bothMatched.length > 0 ? bothMatched : basePool;

      const rankOf = (c) => c.textScore + Math.min(18, c.parsed.length * 0.35);
      pool.sort((a, b) => rankOf(b) - rankOf(a));

      let outLines = null;
      let chosenBest = pool[0];
      let chosenDur = pool[0].itemDur;
      let usedDspLock = false;
      let dspShiftSec = 0;

      if (dspEnvelope) {
        let champion = null;
        for (const cand of pool.slice(0, 8)) {
          const aligned = this._computeDspAlignment(cand.parsed, cand.itemDur, dspEnvelope);
          if (!aligned.isVerifiedLock) continue;
          const marginBonus = Math.min(0.15, Math.max(0, Number(aligned.margin) || 0)) * 120;
          const granBonus = cand.timingType === 'syllable' ? 32 : (cand.timingType === 'word' ? 22 : 0);
          const combinedQuality = (cand.textScore * 0.45) + (aligned.score * 140) + 24 + marginBonus + granBonus;
          if (!champion || combinedQuality > champion.combinedQuality) {
            champion = { ...aligned, cand, combinedQuality };
          }
        }
        if (champion && champion.isVerifiedLock && Array.isArray(champion.lines) && champion.lines.length >= 3) {
          const vadShift = Number(champion.shiftSec) || 0;
          const vadScore = Number(champion.score) || 0;
          const vadMargin = Number(champion.margin) || 0;
          outLines = champion.lines.map(l => ({
            ...l,
            words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined,
            _vocalVadVerified: true,
            _vocalVadShiftSec: vadShift,
            _vocalVadScore: vadScore,
            _vocalVadMargin: vadMargin
          }));
          chosenBest = champion.cand;
          chosenDur = dspEnvelope.actualDur || champion.cand.itemDur;
          usedDspLock = true;
          dspShiftSec = vadShift;
        }
      }

      if (!outLines) {
        // Si ya conocemos la duración real del audio, respetar la prioridad directa por duración exacta + granularidad
        if (hasRealDur) {
          chosenBest = pool[0];
          chosenDur = chosenBest.itemDur;
        } else {
          let bestCluster = [];
          let bestClusterScore = -999999;
          for (const cand of pool) {
            const cluster = pool.filter(o => Math.abs(o.firstLineTimeSec - cand.firstLineTimeSec) <= 1.5 && Math.abs(o.itemDur - cand.itemDur) <= 4.0);
            const avgMetaScore = cluster.reduce((acc, x) => acc + x.textScore, 0) / cluster.length;
            const clusterHasRich = cluster.some(x => x.timingType === 'syllable' || x.timingType === 'word');
            const clusterRank = (cluster.length * 32) + avgMetaScore + (clusterHasRich ? 28 : 0) + Math.min(20, cand.parsed.length * 0.4);
            if (clusterRank > bestClusterScore) {
              bestClusterScore = clusterRank;
              bestCluster = cluster;
            }
          }
          const chosenPool = bestCluster.length > 0 ? bestCluster : pool;
          chosenPool.sort((a, b) => rankOf(b) - rankOf(a));
          chosenBest = chosenPool[0];
          const durs = chosenPool.map(c => c.itemDur).filter(d => Number.isFinite(d) && d > 40).sort((a, b) => a - b);
          chosenDur = durs.length > 0 ? durs[Math.floor(durs.length / 2)] : chosenBest.itemDur;
        }
        outLines = chosenBest.parsed.map(l => ({
          ...l,
          elasticOffsetSec: 0,
          words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined
        }));
      }

      if (key && Array.isArray(outLines) && outLines.length >= 3) {
        this.studioReferenceMap.set(key, {
          studioDur: chosenDur,
          t0: outLines[0].timeSec,
          phrases: this._extractVocalPhrasesFromLines(outLines, 80),
          parsedLines: outLines,
          isBuiltInCustom: Boolean(chosenBest.isBuiltInCustom)
        });
        this.knownLeadingSilenceMap.set(key, 0);
        if (this.currentTrackKey === key) this.autoLeadingSilenceSec = 0;

        const isExactSyl = this.hasExactSyllableLyrics(outLines, {
          timingType: chosenBest.timingType || 'line',
          provider: String(chosenBest.item?.provider || 'lrclib')
        });
        this.metaCache.set(key, {
          timingType: chosenBest.timingType || 'line',
          provider: String(chosenBest.item?.provider || 'lrclib'),
          attribution: chosenBest.item?.attribution || null,
          isPlain: false,
          isDspAligned: usedDspLock,
          isExactSyllableFile: isExactSyl,
          dspShiftSec
        });
      }

      if (Array.isArray(outLines) && outLines.length >= 2) {
        this._computeAcousticSyllablesForLines(key, outLines);
      }

      return outLines;
    }

    _alignLinesToUltraStarVocalOnsets(lines, vocalOnsetsSec) {
      return false;
    }

    async _fetchTopCatalogChartLyricsOrOnsets(track, key) {
      if (!track) return null;
      if (!this.topVocalOnsetsMap) this.topVocalOnsetsMap = new Map();
      window._topChartJsonMemoryCache = window._topChartJsonMemoryCache || new Map();

      if (!window.RELEASE_TAGS_MAP && typeof window.loadReleaseTagsMap === 'function') {
        await window.loadReleaseTagsMap().catch(() => {});
      }

      let audioFilename = '';
      let preferredTag = '';
      if (typeof dualStreamEngine !== 'undefined' && dualStreamEngine && typeof dualStreamEngine._resolveTopAudio === 'function') {
        const topMatch = dualStreamEngine._resolveTopAudio(track);
        if (topMatch && topMatch.filename) {
          audioFilename = topMatch.filename;
          preferredTag = topMatch.tag || '';
        }
      }
      if (!audioFilename && Array.isArray(window.TOP_SONGS_CATALOG)) {
        const norm = (s) => repairSpanishBrokenAccents(String(s || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
        const tNorm = norm(track.title);
        const aNorm = norm(track.artist);
        if (tNorm) {
          const found = window.TOP_SONGS_CATALOG.find(item => {
            const itT = norm(item.title);
            const itA = norm(item.artist);
            return itT === tNorm && (!aNorm || !itA || itA.includes(aNorm) || aNorm.includes(itA));
          });
          if (found) {
            const rawId = String(found.raw_id || found.id || '').replace(/^top_/, '');
            audioFilename = found.audio_url || (rawId ? `${rawId}.mp3` : '');
          }
        }
      }
      if (!audioFilename) return null;

      const chartFilename = String(audioFilename).replace(/\.mp3$/i, '.json');
      const rawMapEntry = window.RELEASE_TAGS_MAP && window.RELEASE_TAGS_MAP[chartFilename];
      const mapTag = rawMapEntry ? String(Array.isArray(rawMapEntry) ? rawMapEntry[0] : rawMapEntry) : null;
      const exactTag = (typeof window.getReleaseTagForFile === 'function' ? window.getReleaseTagForFile(chartFilename) : null) ||
                       mapTag ||
                       preferredTag ||
                       null;
      const searchTags = exactTag
        ? [exactTag, '9', '8', '3', '4', '5', '6', '7', '10', '11', '12', '13', '14', '15'].filter((v, i, a) => v && a.indexOf(v) === i)
        : ['9', '8', '3', '4', '5', '6', '7', '10', '11', '12', '13', '14', '15'];

      try {
        let chartData = window._topChartJsonMemoryCache.get(chartFilename);
        if (!chartData) {
          for (const tag of searchTags) {
            const rawUrl = `https://github.com/Bruala33/renacer/releases/download/${tag}/${chartFilename}`;
            const proxyUrl = `https://drive-proxi.jocomomolobruno.workers.dev/?url=${encodeURIComponent(rawUrl)}`;
            try {
              const ctrl = new AbortController();
              const tid = setTimeout(() => ctrl.abort(), 3200);
              const resp = await fetch(proxyUrl, { signal: ctrl.signal });
              clearTimeout(tid);
              if (resp.ok) {
                chartData = await resp.json();
                if (chartData) {
                  window._topChartJsonMemoryCache.set(chartFilename, chartData);
                  break;
                }
              }
            } catch (_) {}
          }
        }
        if (!chartData) return null;

        const rawChartLyrics = Array.isArray(chartData.lyrics) ? chartData.lyrics : (chartData.metadata && Array.isArray(chartData.metadata.lyrics) ? chartData.metadata.lyrics : null);
        if (Array.isArray(rawChartLyrics) && rawChartLyrics.length >= 4) {
          const lines = this.convertNativeLyricsArrayToLines(rawChartLyrics);
          if (lines.length >= 4) {
            return { type: 'lyrics', lines, duration: Number(chartData.duration) || 195 };
          }
        }
      } catch (_) {}
      return null;
    }

    _scorePhraseSetAgainstAudioProfile() {
      return { bestShiftSec: 0, bestSlope: 0, bestScore: 0 };
    }

    _recomputeAudioAlignmentShift(track, key, explicitLines = null) {
      if (!key) return 0;
      this.knownLeadingSilenceMap.set(key, 0);
      if (this.currentTrackKey === key) {
        this.autoLeadingSilenceSec = 0;
      }
      const zeroOut = (arr) => {
        if (!Array.isArray(arr)) return;
        for (let i = 0; i < arr.length; i++) {
          if (arr[i]) arr[i].elasticOffsetSec = 0;
        }
      };
      if (explicitLines) zeroOut(explicitLines);
      if (Array.isArray(this.currentLyrics) && this.currentTrackKey === key) {
        zeroOut(this.currentLyrics);
      }
      return 0;
    }

    _detectPhraseLanguage(text, langHint = 'auto') {
      const hint = String(langHint || '').toLowerCase();
      if (hint === 'en' || hint === 'es' || hint === 'pt' || hint === 'fr' || hint === 'it') return hint;
      const s = String(text || '');
      if (/[áéíóúüñ¿¡ÁÉÍÓÚÜÑ]/.test(s)) return 'es';
      const low = ` ${s.toLowerCase()} `;
      let enScore = 0;
      let esScore = 0;
      if (/(?:n't|'ve|'ll|'re|'m|'d|\bthe\b|\byou\b|\byour\b|\bthat\b|\bthis\b|\bwith\b|\bwhat\b|\bwhen\b|\bfrom\b|\blove\b|\bknow\b|\bjust\b|\blike\b|\bmake\b|\btime\b|\bfeel\b|\bheart\b|\bnight\b|\bbaby\b|\bnever\b|\bgonna\b|\bwanna\b|\babout\b|\bthere\b|\bwhere\b)/.test(low)) {
        enScore += 3;
      }
      if (/\b(?:i|my|we|she|he|they|are|was|were|have|has|will|can|not|all|out|now|down|back|here|come|take|give|away|over|into|only)\b/.test(low)) {
        enScore += 2;
      }
      if (/\b(?:que|los|las|por|para|con|una|como|pero|todo|toda|nada|siempre|nunca|cuando|donde|quiero|puedo|tengo|estoy|eres|vida|amor|noche|corazon|alma|cielo|fuego|tiempo|besos|ojos|solo|sin|mis|tus|sus|del|muy|mas)\b/.test(low)) {
        esScore += 3;
      }
      return enScore > esScore ? 'en' : 'es';
    }

    _splitWordIntoNaturalPhoneticSyllables(word, langHint = 'auto') {
      const clean = String(word || '').trim();
      if (!clean) return [];
      if (clean.length <= 3) return [clean];

      // Separar puntuación final para pegarla a la última sílaba
      const mPunct = clean.match(/^(.+?)([,.;:?!…)"'\]]*)$/);
      const core = mPunct ? mPunct[1] : clean;
      const tailPunct = mPunct ? mPunct[2] : '';
      if (core.length <= 3) return [clean];

      const isEnglish = (langHint === 'en') || (
        langHint !== 'es' &&
        !/[áéíóúüñÁÉÍÓÚÜÑ]/.test(core) &&
        /(?:n't$|'ve$|'ll$|'re$|'d$|'s$|tion$|sion$|ght$|tch$|ck$|wh|sh|th)/i.test(core)
      );

      if (isEnglish) {
        const lower = core.toLowerCase();
        // Contar y localizar núcleos vocálicos reales en inglés (respetando dígrafos, 'e' muda final y '-ed' mudo)
        const enNuclei = [];
        const isEnVowel = (ch) => /[aeiouy]/.test(ch);
        let idx = 0;
        while (idx < lower.length) {
          if (isEnVowel(lower[idx])) {
            const start = idx;
            let end = idx;
            while (end + 1 < lower.length && isEnVowel(lower[end + 1])) {
              const pair = lower[end] + lower[end + 1];
              // Hiatos claros en inglés (ej. re-al, cre-ate, gi-ant, po-et, qui-et, ra-di-o)
              if (/^(?:eo|ia|io|iu|ua|uo)$/.test(pair) && !/^(?:tion|sion|cious|tious)$/.test(lower.slice(Math.max(0, end - 1), end + 4))) {
                break;
              }
              end++;
            }
            enNuclei.push({ start, end });
            idx = end + 1;
          } else {
            idx++;
          }
        }

        // Eliminar 'e' muda final (love, time, make, dance, shine, alone -> a-lone), conservando -le silábica (lit-tle, peo-ple)
        if (enNuclei.length >= 2) {
          const lastN = enNuclei[enNuclei.length - 1];
          const isFinalSingleE = lastN.start === lastN.end && lastN.end === lower.length - 1 && lower[lastN.end] === 'e';
          const isSyllabicLe = isFinalSingleE && lower.length >= 3 && lower[lower.length - 2] === 'l' && !isEnVowel(lower[lower.length - 3]);
          if (isFinalSingleE && !isSyllabicLe) {
            enNuclei.pop();
          } else if (
            lastN.start === lastN.end &&
            lastN.end === lower.length - 2 &&
            lower.endsWith('ed') &&
            lower.length >= 4 &&
            !/[td]/.test(lower[lower.length - 3])
          ) {
            // Pasado -ed sin sílaba extra (loved, walked, danced, changed)
            enNuclei.pop();
          } else if (
            lastN.start === lastN.end &&
            lastN.end === lower.length - 2 &&
            lower.endsWith('es') &&
            lower.length >= 4 &&
            !/[sxzch]/.test(lower[lower.length - 3])
          ) {
            // Plurales/verbos -es mudos (makes, loves, comes, takes)
            enNuclei.pop();
          }
        }

        if (enNuclei.length <= 1) return [clean];

        const isEnOnsetCluster = (c1, c2) => /^(?:bl|br|cl|cr|dr|fl|fr|gl|gr|pl|pr|tr|ch|sh|th|ph|wh|qu|st|sp|sk|sm|sn|sw|tw)$/.test(c1 + c2);
        const enSyls = [];
        let sStart = 0;
        for (let n = 0; n < enNuclei.length - 1; n++) {
          const v1End = enNuclei[n].end;
          const v2Start = enNuclei[n + 1].start;
          const cons = v2Start - v1End - 1;
          let splitIdx = v1End + 1;
          if (cons <= 0) splitIdx = v2Start;
          else if (cons === 1) splitIdx = v1End + 1;
          else if (cons === 2) {
            splitIdx = isEnOnsetCluster(lower[v1End + 1], lower[v1End + 2]) ? (v1End + 1) : (v1End + 2);
          } else {
            splitIdx = isEnOnsetCluster(lower[v2Start - 2], lower[v2Start - 1]) ? (v2Start - 2) : (v2Start - 1);
          }
          enSyls.push(core.slice(sStart, splitIdx));
          sStart = splitIdx;
        }
        enSyls.push(core.slice(sStart) + tailPunct);
        return enSyls.filter(Boolean);
      }

      const isVowel = (ch) => /[aeiouáéíóúüAEIOUÁÉÍÓÚÜyY]/.test(ch);
      const isWeakAccented = (ch) => /[íúÍÚ]/.test(ch);
      const isStrongVowel = (ch) => /[aeoáéóAEOÁÉÓ]/.test(ch);
      const isLiquidCluster = (c1, c2) => {
        const pair = (c1 + c2).toLowerCase();
        return /^(?:bl|br|cl|cr|dr|fl|fr|gl|gr|pl|pr|tr|ch|ll|rr|qu|gu|sh|th|ph)$/.test(pair);
      };

      // Identificar núcleos vocálicos respetando diptongos y rompiendo hiatos acentuados (ej. "a-hí", "co-ra-zón", "re-fle-jo")
      const nuclei = [];
      let i = 0;
      while (i < core.length) {
        if (isVowel(core[i])) {
          let start = i;
          let end = i;
          while (end + 1 < core.length) {
            const curV = core[end];
            const nextCh = core[end + 1];
            // H intercalada en hiato (ej. "ahí", "ahora")
            if ((nextCh === 'h' || nextCh === 'H') && end + 2 < core.length && isVowel(core[end + 2])) {
              if (isWeakAccented(core[end + 2]) || isWeakAccented(curV) || (isStrongVowel(curV) && isStrongVowel(core[end + 2]))) {
                break;
              }
              end += 2;
              continue;
            }
            if (!isVowel(nextCh)) break;
            // Romper hiato si hay vocal débil tónica (í, ú) o dos vocales fuertes (a, e, o)
            if (isWeakAccented(curV) || isWeakAccented(nextCh) || (isStrongVowel(curV) && isStrongVowel(nextCh))) {
              break;
            }
            end++;
          }
          nuclei.push({ start, end });
          i = end + 1;
        } else {
          i++;
        }
      }

      if (nuclei.length <= 1) return [clean];

      const syllables = [];
      let sylStart = 0;
      for (let n = 0; n < nuclei.length - 1; n++) {
        const v1End = nuclei[n].end;
        const v2Start = nuclei[n + 1].start;
        const consCount = v2Start - v1End - 1;
        let splitIdx = v1End + 1;

        if (consCount <= 0) {
          splitIdx = v2Start;
        } else if (consCount === 1) {
          splitIdx = v1End + 1; // V-CV
        } else if (consCount === 2) {
          const c1 = core[v1End + 1];
          const c2 = core[v1End + 2];
          splitIdx = isLiquidCluster(c1, c2) ? (v1End + 1) : (v1End + 2);
        } else {
          const cPenult = core[v2Start - 2];
          const cLast = core[v2Start - 1];
          splitIdx = isLiquidCluster(cPenult, cLast) ? (v2Start - 2) : (v2Start - 1);
        }

        syllables.push(core.slice(sylStart, splitIdx));
        sylStart = splitIdx;
      }
      syllables.push(core.slice(sylStart) + tailPunct);
      return syllables.filter(Boolean);
    }

    tokenizePhraseIntoNaturalSyllables(text, targetDurationMs = 2200, langHint = 'auto') {
      const words = String(text || '').trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) return [];
      const effLang = this._detectPhraseLanguage(text, langHint);
      const isEnglish = effLang === 'en';

      // 1. Dividir todas las palabras en sílabas fonéticas reales según idioma
      const rawSyls = [];
      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const w = words[wIdx];
        const parts = this._splitWordIntoNaturalPhoneticSyllables(w, effLang);
        const coreW = w.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ']+$/g, '');
        const hasWordAccent = /[áéíóúÁÉÍÓÚ]/.test(coreW);
        for (let p = 0; p < parts.length; p++) {
          const isLastInWord = (p === parts.length - 1);
          const sText = parts[p];
          const cleanPart = sText.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
          const hasAccent = /[áéíóúÁÉÍÓÚ]/.test(sText);
          const hasPunct = /[,.;:?!…]/.test(sText);
          const hasStrongPunct = /[,.;:?!…]/.test(sText);
          let isStressed = false;
          if (isEnglish) {
            if (parts.length === 1) {
              isStressed = cleanPart.length >= 3 && !/^(?:the|and|for|but|are|was|you|her|his|its|our|who|can|not|all|too|out|off|now)$/i.test(cleanPart);
            } else if (/^(?:tion|sion|ing|ness|ment|ful|less|ly)$/i.test(parts[parts.length - 1].replace(/[^a-z]/gi, ''))) {
              isStressed = (p === Math.max(0, parts.length - 2));
            } else {
              isStressed = (p === 0);
            }
          } else {
            isStressed = hasAccent ||
              (!hasWordAccent && parts.length > 1 && p === parts.length - 2 && /[aeiounsAEIOUNS]$/.test(coreW)) ||
              (!hasWordAccent && parts.length > 1 && isLastInWord && !/[aeiounsAEIOUNS]$/.test(coreW)) ||
              (parts.length === 1 && coreW.length >= 3);
          }

          const isShortFuncWord = isEnglish
            ? /^(?:the|a|an|to|of|in|on|at|by|for|and|or|but|as|is|be|my|me|it|we|he|so|no|do)$/i.test(cleanPart)
            : /^(?:y|e|o|u|a|de|la|el|en|al|lo|le|me|te|se|mi|tu|su|un|no|ni|si|que|por|con|del|las|los)$/i.test(cleanPart);
          const hasClusterOnset = /^(?:br|bl|cr|cl|dr|fl|fr|gl|gr|pl|pr|tr|str|spr|scr|thr|ch|sh|th|ll|rr)/i.test(cleanPart);
          const hasCodaConsonant = /[bcdfghjklmnpqrstvwxyzñ]$/i.test(cleanPart);
          const hasDiphthong = /[aeoáéóAEOÁÉÓ]{2}|[aeiouáéíóú]{2}/i.test(cleanPart);

          let weight = 1.0;
          if (isShortFuncWord && parts.length === 1 && !hasAccent) weight = 0.72;
          else if (cleanPart.length <= 2 && !hasAccent) weight = 0.80;
          else if (cleanPart.length >= 4) weight = 1.14;
          if (hasDiphthong) weight *= 1.12;
          if (hasCodaConsonant && cleanPart.length >= 3) weight *= 1.09;
          if (hasClusterOnset) weight *= 1.07;
          if (isStressed) weight *= 1.28;
          if (isLastInWord) weight *= 1.08;
          if (hasStrongPunct) weight *= 1.38;

          const minDurMs = isShortFuncWord && parts.length === 1
            ? 56
            : ((isStressed || hasCodaConsonant || hasClusterOnset || cleanPart.length >= 4) ? 84 : 68);

          rawSyls.push({
            rawText: sText,
            wordIdx: wIdx,
            isWordStart: (p === 0),
            isWordEnd: isLastInWord,
            isStressed,
            hasPunct,
            minDurMs,
            weight
          });
        }
      }

      // 1b. Detectar sinalefas inter-palabra solo en lenguas romances (en inglés las vocales inter-palabra se articulan más separadas)
      if (!isEnglish) {
        const endsWithVowelRe = /[aeiouáéíóúüAEIOUÁÉÍÓÚÜyY]$/;
        const startsWithVowelOrHRe = /^[¡¿"'(\[]*(?:[aeiouáéíóúüAEIOUÁÉÍÓÚÜyY]|h[aeiouáéíóúüAEIOUÁÉÍÓÚÜ])/i;
        const shortFunctionWordRe = /^(?:y|e|o|u|a|mi|tu|su|me|te|se|le|lo|la|de|no|ni|si|sí|que|el|en|al|un|ya)$/i;
        for (let i = 1; i < rawSyls.length; i++) {
          const prev = rawSyls[i - 1];
          const cur = rawSyls[i];
          if (!prev.isWordEnd || prev.hasPunct) continue;
          const prevClean = prev.rawText.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
          const curClean = cur.rawText.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
          if (!prevClean || !curClean) continue;
          if (endsWithVowelRe.test(prevClean) && startsWithVowelOrHRe.test(curClean)) {
            cur.isSinalefaJoin = true;
            const prevWordText = String(words[prev.wordIdx] || '').replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]/g, '');
            const isShortFunc = prevClean.length <= 2 || shortFunctionWordRe.test(prevWordText);
            if (isShortFunc) {
              prev.weight *= 0.50;
              cur.weight *= 0.54;
            } else {
              prev.weight *= 0.64;
              cur.weight *= 0.56;
            }
          }
        }
      }

      // 2. Mantener resolución sílaba a sílaba íntegra (solo fusionar dentro de la misma palabra si excede 36 sílabas o <85ms/sílaba)
      const spanMs = Math.max(520, Number(targetDurationMs) || 2200);
      const maxComfortableTokens = Math.max(4, Math.min(36, Math.floor(spanMs / 85)));

      const tokens = rawSyls.map(s => ({ ...s }));

      while (tokens.length > maxComfortableTokens && tokens.length > 4) {
        let bestMergeIdx = -1;
        let minCombinedWeight = 1e9;
        for (let i = 0; i < tokens.length - 1; i++) {
          // Solo permitir unir sílabas dentro de la MISMA palabra (!tokens[i].isWordEnd)
          if (tokens[i].isWordEnd) continue;
          const score = tokens[i].weight + tokens[i + 1].weight;
          if (score < minCombinedWeight) {
            minCombinedWeight = score;
            bestMergeIdx = i;
          }
        }
        if (bestMergeIdx === -1) break;
        const a = tokens[bestMergeIdx];
        const b = tokens[bestMergeIdx + 1];
        tokens.splice(bestMergeIdx, 2, {
          rawText: a.rawText + b.rawText,
          wordIdx: a.wordIdx,
          isWordStart: a.isWordStart,
          isWordEnd: b.isWordEnd,
          isStressed: Boolean(a.isStressed || b.isStressed),
          isSinalefaJoin: Boolean(a.isSinalefaJoin),
          hasPunct: Boolean(a.hasPunct || b.hasPunct),
          minDurMs: Math.min(115, Math.round((Number(a.minDurMs) || 68) * 0.65 + (Number(b.minDurMs) || 68) * 0.65)),
          weight: a.weight * 0.72 + b.weight
        });
      }

      // Dar prioridad de duración a la sílaba tónica de la última palabra (p. ej. "a-MAN-te" -> "man", "a-MOR" -> "mor")
      if (tokens.length > 0) {
        const lastWordIdx = tokens[tokens.length - 1].wordIdx;
        let lastStressIdx = tokens.length - 1;
        for (let i = tokens.length - 1; i >= 0 && tokens[i].wordIdx === lastWordIdx; i--) {
          if (tokens[i].isStressed) {
            lastStressIdx = i;
            break;
          }
        }
        tokens[lastStressIdx].weight *= 1.26;
        tokens[lastStressIdx].isPhraseCadenceStress = true;
      }

      return tokens.map(t => ({
        text: t.rawText,
        displayText: t.rawText + (t.isWordEnd ? ' ' : ''),
        wordIdx: t.wordIdx,
        isWordStart: Boolean(t.isWordStart),
        isWordEnd: Boolean(t.isWordEnd),
        isStressed: Boolean(t.isStressed),
        isSinalefaJoin: Boolean(t.isSinalefaJoin),
        isPhraseCadenceStress: Boolean(t.isPhraseCadenceStress),
        hasPunct: Boolean(t.hasPunct),
        minDurMs: t.isSinalefaJoin ? 45 : (Number(t.minDurMs) || 68),
        weight: t.weight
      }));
    }

    _computeAcousticSyllablesForLines(key, linesArr) {
      if (!Array.isArray(linesArr) || linesArr.length === 0) return;
      const profile = key ? this.audioWaveformProfiles.get(key) : null;
      const hasAudioProfile = Boolean(profile && profile.vocCurve && profile.vocCurve.length >= 80);
      const hopSec = hasAudioProfile ? (profile.hopSec || 0.025) : 0.025;
      const vocCurve = hasAudioProfile ? profile.vocCurve : null;
      const vocMidDb = hasAudioProfile ? profile.vocMidDb : null;
      const sylOnset = hasAudioProfile ? (profile.sylOnset || profile.vocAttack) : null;
      const thVoc = hasAudioProfile && Number.isFinite(profile.thVoc) ? profile.thVoc : -39.0;
      const maxProfileSec = hasAudioProfile ? (vocCurve.length * hopSec) : 0;

      for (let i = 0; i < linesArr.length; i++) {
        const line = linesArr[i];
        if (!line || line.isIntroCard || line.isMetadata || line.isCue || line._isPlainOnly || line._isUnalignedPlainLyrics) continue;
        const cleanText = repairSpanishBrokenAccents(String(line.text || '').trim());
        if (!cleanText) continue;

        // Respetar siempre los tiempos nativos palabra/sílaba (TTML, YRC, Enhanced LRC, LyricsPlus)
        if (line.hasNativeWordTiming && Array.isArray(line.words) && line.words.length >= 2) {
          const lineStart = Number(line.timeSec) || 0;
          const nextL = (i + 1 < linesArr.length) ? linesArr[i + 1] : null;
          const maxLineEnd = nextL && Number.isFinite(Number(nextL.timeSec))
            ? Math.max(lineStart + 0.4, Number(nextL.timeSec) - 0.03)
            : (Number.isFinite(Number(line.endTimeSec)) ? Number(line.endTimeSec) : (lineStart + 4.5));
          const nativeAcoustic = [];
          for (let wi = 0; wi < line.words.length; wi++) {
            const w = line.words[wi];
            const ws = Number.isFinite(Number(w.timeSec)) ? Math.max(0, Number(w.timeSec)) : lineStart;
            const nextW = line.words[wi + 1];
            const rawWe = Number.isFinite(Number(w.endSec)) && Number(w.endSec) > ws + 0.04
              ? Number(w.endSec)
              : (nextW && Number.isFinite(Number(nextW.timeSec)) && Number(nextW.timeSec) > ws + 0.04
                  ? Number(nextW.timeSec)
                  : Math.min(maxLineEnd, ws + 0.42));
            const we = Math.max(ws + 0.06, rawWe);
            w.timeSec = +ws.toFixed(3);
            w.endSec = +we.toFixed(3);
            nativeAcoustic.push({
              time: Math.round(ws * 1000),
              dur: Math.max(80, Math.round((we - ws) * 1000)),
              text: String(w.text ?? '')
            });
          }
          line.vocalStartMs = nativeAcoustic[0].time;
          const lastNat = nativeAcoustic[nativeAcoustic.length - 1];
          line.vocalEndMs = lastNat.time + lastNat.dur;
          line.acousticSyllables = nativeAcoustic;
          line._hasAcousticGeneratedWords = false;
          if (!Number.isFinite(Number(line.endTimeSec)) || Number(line.endTimeSec) < line.vocalEndMs / 1000) {
            line.endTimeSec = +(line.vocalEndMs / 1000).toFixed(2);
          }
          continue;
        }

        const liveTimeSec = Number.isFinite(Number(line.timeSec))
          ? Number(line.timeSec)
          : (Number(line._origTimeSec) || 0);
        line._origTimeSec = liveTimeSec;

        const nextLine = (i + 1 < linesArr.length) ? linesArr[i + 1] : null;
        const nextLiveSec = nextLine
          ? (Number.isFinite(Number(nextLine.timeSec)) ? Number(nextLine.timeSec) : (Number(nextLine._origTimeSec) || (liveTimeSec + 3.6)))
          : (liveTimeSec + 3.6);
        if (nextLine) {
          nextLine._origTimeSec = nextLiveSec;
        }
        const elasticOff = Number.isFinite(line.elasticOffsetSec) ? line.elasticOffsetSec : 0;
        const nextElasticOff = nextLine && Number.isFinite(nextLine.elasticOffsetSec) ? nextLine.elasticOffsetSec : elasticOff;

        const baseStartSec = Math.max(0.02, liveTimeSec + elasticOff);
        const nextStartSec = nextLine
          ? Math.max(baseStartSec + 0.45, nextLiveSec + nextElasticOff)
          : (baseStartSec + 3.5);

        const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
        const naturalPhraseDurSec = Math.max(0.75, Math.min(4.5, wordCount * 0.41 + 0.34));

        let vocalStartSec = baseStartSec;
        let vocalEndSec = Math.min(nextStartSec - 0.04, baseStartSec + naturalPhraseDurSec);

        // 1. Si tenemos el perfil acústico de 25ms de la canción, ajustar micro-ataque dentro de [-160ms, +220ms]
        //    sin permitir jamás que una línea empuje en cascada a las siguientes.
        if (hasAudioProfile && baseStartSec + 0.35 < maxProfileSec) {
          const searchStartF = Math.max(
            0,
            Math.floor(Math.max(0.02, baseStartSec - 0.16) / hopSec)
          );
          const searchEndF = Math.min(
            vocCurve.length - 4,
            Math.ceil(Math.min(nextStartSec - 0.25, baseStartSec + 0.22) / hopSec)
          );
          const baseF = Math.min(vocCurve.length - 1, Math.max(0, Math.round(baseStartSec / hopSec)));

          if (sylOnset && searchStartF < searchEndF) {
            let bestEntryF = baseF;
            let bestEntryScore = -1e9;
            for (let f = searchStartF; f <= searchEndF; f++) {
              if (vocMidDb && vocMidDb[f] < thVoc - 3.2) continue;
              const distSec = (f - baseF) * hopSec;
              const sc = (sylOnset[f] * 2.1) + (vocCurve[f] - thVoc) * 0.22 - (distSec * distSec) * 18.0;
              if (sc > bestEntryScore) {
                bestEntryScore = sc;
                bestEntryF = f;
              }
            }
            vocalStartSec = +(bestEntryF * hopSec).toFixed(3);
          }

          // Detectar dónde termina realmente el cantante de cantar la frase (antes de la pausa de respiración)
          const minEndSec = Math.min(nextStartSec - 0.05, vocalStartSec + Math.max(0.45, Math.min(1.5, wordCount * 0.20)));
          const maxEndSec = Math.min(nextStartSec - 0.04, vocalStartSec + naturalPhraseDurSec + 0.45, maxProfileSec - 0.04);
          if (maxEndSec > minEndSec && vocMidDb) {
            const fMinEnd = Math.max(0, Math.round(minEndSec / hopSec));
            const fMaxEnd = Math.min(vocMidDb.length - 1, Math.round(maxEndSec / hopSec));
            const breathFramesRequired = Math.max(4, Math.round(0.14 / hopSec));
            let foundBreathEndSec = null;

            for (let f = fMinEnd; f + breathFramesRequired <= fMaxEnd; f++) {
              let silentCnt = 0;
              for (let b = 0; b < breathFramesRequired; b++) {
                if (vocMidDb[f + b] < thVoc - 1.2) silentCnt++;
              }
              if (silentCnt >= breathFramesRequired) {
                foundBreathEndSec = +(f * hopSec).toFixed(3);
                break;
              }
            }
            vocalEndSec = foundBreathEndSec !== null ? foundBreathEndSec : maxEndSec;
          }
        }

        const vocalStartMs = Math.round(vocalStartSec * 1000);
        const maxAllowedEndMs = Math.max(vocalStartMs + 320, Math.round((nextStartSec - 0.03) * 1000));
        const vocalEndMs = Math.min(maxAllowedEndMs, Math.max(vocalStartMs + 360, Math.round(vocalEndSec * 1000)));
        const phraseSpanMs = Math.max(320, vocalEndMs - vocalStartMs);

        // 2. Tokenizar la frase en sílabas fonéticas naturales adaptadas a la duración vocal real
        const tokens = this.tokenizePhraseIntoNaturalSyllables(cleanText, phraseSpanMs);
        const K = tokens.length;
        if (K === 0) continue;

        const minStepMs = Math.max(85, Math.min(195, Math.floor(phraseSpanMs / Math.max(1.2, K * 1.18))));
        const totalWeight = tokens.reduce((acc, t) => acc + t.weight, 0) || K;

        // Calcular posiciones esperadas (prior fonético ponderado por vocales abiertas, acentos y pausas)
        const priorTimesMs = new Array(K);
        let cumW = 0;
        const effectiveSpanMs = Math.max(K * minStepMs, phraseSpanMs - Math.round(phraseSpanMs / (K + 1.5)) * 0.36);
        for (let k = 0; k < K; k++) {
          priorTimesMs[k] = Math.round(vocalStartMs + (cumW / totalWeight) * effectiveSpanMs);
          cumW += tokens[k].weight;
        }

        // 3. Alineación Dinámica Monótona (Viterbi 25ms) de cada sílaba con los picos reales de articulación vocal (sylOnset)
        const finalTimesMs = new Array(K);
        if (hasAudioProfile && sylOnset && (vocalEndSec <= maxProfileSec)) {
          const stepMs = Math.round(hopSec * 1000); // 25ms
          const minStepFrames = Math.max(3, Math.round(minStepMs / stepMs));
          const f0 = Math.max(0, Math.round(vocalStartMs / stepMs));
          const f1 = Math.min(sylOnset.length - 1, Math.max(f0 + K * 2, Math.round(vocalEndMs / stepMs)));
          const nGrid = f1 - f0 + 1;

          if (nGrid >= K + 2 && K >= 2) {
            const dp = Array.from({ length: K }, () => new Float32Array(nGrid).fill(-1e9));
            const back = Array.from({ length: K }, () => new Int32Array(nGrid).fill(0));

            for (let g = 0; g < nGrid; g++) {
              const f = f0 + g;
              const tMs = f * stepMs;
              const dist0 = (tMs - priorTimesMs[0]) / 180.0;
              if (Math.abs(tMs - priorTimesMs[0]) <= 220) {
                const onsetBonus = (sylOnset[f] * 2.3) + Math.max(-2, (vocCurve[f] - thVoc) * 0.25);
                dp[0][g] = onsetBonus - 3.2 * (dist0 * dist0);
              }
            }

            for (let k = 1; k < K; k++) {
              const expGapMs = Math.max(minStepMs, priorTimesMs[k] - priorTimesMs[k - 1]);
              for (let g = k * minStepFrames; g < nGrid; g++) {
                const f = f0 + g;
                const tMs = f * stepMs;
                if (Math.abs(tMs - priorTimesMs[k]) > 380) continue;

                const onsetBonus = (sylOnset[f] * 2.4) + Math.max(-2, (vocCurve[f] - thVoc) * 0.22);
                const priorDiff = (tMs - priorTimesMs[k]) / 240.0;
                const emit = onsetBonus - 1.9 * (priorDiff * priorDiff);

                const maxPrevG = g - minStepFrames;
                const minPrevG = Math.max(0, g - Math.ceil(880 / stepMs));
                let bestPrevVal = -1e9;
                let bestPrevG = -1;

                for (let gp = minPrevG; gp <= maxPrevG; gp++) {
                  if (dp[k - 1][gp] <= -1e8) continue;
                  const gapMs = (g - gp) * stepMs;
                  const gapErr = (gapMs - expGapMs) / 195.0;
                  const cand = dp[k - 1][gp] - 2.6 * (gapErr * gapErr);
                  if (cand > bestPrevVal) {
                    bestPrevVal = cand;
                    bestPrevG = gp;
                  }
                }

                if (bestPrevG !== -1) {
                  dp[k][g] = bestPrevVal + emit;
                  back[k][g] = bestPrevG;
                }
              }
            }

            let bestLastG = -1;
            let bestLastScore = -1e9;
            for (let g = 0; g < nGrid; g++) {
              if (dp[K - 1][g] > bestLastScore) {
                bestLastScore = dp[K - 1][g];
                bestLastG = g;
              }
            }

            if (bestLastG !== -1 && bestLastScore > -1e7) {
              let curG = bestLastG;
              for (let k = K - 1; k >= 0; k--) {
                finalTimesMs[k] = (f0 + curG) * stepMs;
                curG = back[k][curG];
              }
            }
          }
        }

        // Fallback o garantía estricta de separación mínima dentro de [vocalStartMs, maxAllowedEndMs]
        for (let k = 0; k < K; k++) {
          if (!Number.isFinite(finalTimesMs[k])) {
            finalTimesMs[k] = priorTimesMs[k];
          }
          if (k > 0 && finalTimesMs[k] < finalTimesMs[k - 1] + minStepMs) {
            finalTimesMs[k] = finalTimesMs[k - 1] + minStepMs;
          }
          const maxForThisK = maxAllowedEndMs - (K - k) * 75;
          if (finalTimesMs[k] > maxForThisK) {
            finalTimesMs[k] = Math.max(k > 0 ? finalTimesMs[k - 1] + 65 : vocalStartMs, maxForThisK);
          }
        }

        const acousticSyllables = [];
        const syncedWords = [];
        for (let k = 0; k < K; k++) {
          const tMs = finalTimesMs[k];
          const nextT = (k + 1 < K) ? finalTimesMs[k + 1] : Math.min(maxAllowedEndMs, Math.max(tMs + 220, vocalEndMs));
          const durMs = Math.max(80, Math.min(850, nextT - tMs - 10));
          acousticSyllables.push({
            time: tMs,
            dur: durMs,
            text: tokens[k].displayText
          });
          syncedWords.push({
            timeSec: +(tMs / 1000).toFixed(3),
            endSec: +((tMs + durMs) / 1000).toFixed(3),
            text: tokens[k].displayText
          });
        }

        line.vocalStartMs = finalTimesMs[0];
        line.vocalEndMs = Math.min(maxAllowedEndMs, Math.max(finalTimesMs[K - 1] + 200, vocalEndMs));
        line.acousticSyllables = acousticSyllables;

        // Poblar line.words en líneas LRC sin tiempos palabra/sílaba nativos para iluminar sílaba a sílaba
        if (!line.hasNativeWordTiming && (!Array.isArray(line.words) || line.words.length < 2 || line._hasAcousticGeneratedWords)) {
          line.words = syncedWords;
          line._hasAcousticGeneratedWords = true;
        }
        line.timeSec = +(baseStartSec).toFixed(2);
        line.endTimeSec = +(line.vocalEndMs / 1000).toFixed(2);
      }
    }

    async ensureAudioAlignedLyricsForGameplay(track, audioBlob = null, totalDurationSec = 0) {
      if (!track) return [];
      const key = this._makeKey(track);
      const hasBlob = (audioBlob instanceof Blob) && audioBlob.size >= 40000;

      const decodeProfileTask = (async () => {
        const existingProfile = this.audioWaveformProfiles.get(key);
        if ((!existingProfile || !existingProfile.isFullPass || (existingProfile.hopSec && existingProfile.hopSec > 0.03)) &&
            hasBlob &&
            typeof dualStreamEngine !== 'undefined' &&
            dualStreamEngine &&
            typeof dualStreamEngine._decodeAndStoreWaveformProfile === 'function') {
          try {
            const maxBytes = Math.min(audioBlob.size, 4718592);
            const buf = await audioBlob.slice(0, maxBytes).arrayBuffer();
            await dualStreamEngine._decodeAndStoreWaveformProfile(track, key, buf, 250, true, true);
          } catch (_) {}
        }
      })();

      const [calibratedLines] = await Promise.all([
        this.fetchAndCalibrateLyricsForBlob(track, hasBlob ? audioBlob : null, totalDurationSec),
        decodeProfileTask
      ]);

      if (!Array.isArray(calibratedLines) || calibratedLines.length === 0 || calibratedLines[0]._isPlainOnly) return [];
      const finalLines = calibratedLines.map(l => ({
        ...l,
        elasticOffsetSec: 0,
        words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined,
        acousticSyllables: Array.isArray(l.acousticSyllables) ? l.acousticSyllables.map(s => ({ ...s })) : undefined
      }));
      if (!this.isVoiceVerifiedFor(key, totalDurationSec)) {
        this._recomputeAudioAlignmentShift(track, key, finalLines);
      }
      this._computeAcousticSyllablesForLines(key, finalLines);
      return finalLines;
    }

    async refineReconstructedKaraokeLinesWithAudio(track, reconstructedLines, audioBlob = null, totalDurationSec = 0) {
      if (!Array.isArray(reconstructedLines) || reconstructedLines.length === 0) return reconstructedLines;
      const key = track ? this._makeKey(track) : '';
      if (key && (audioBlob instanceof Blob) && audioBlob.size >= 40000) {
        const existingProfile = this.audioWaveformProfiles.get(key);
        if ((!existingProfile || !existingProfile.isFullPass || (existingProfile.hopSec && existingProfile.hopSec > 0.03)) &&
            typeof dualStreamEngine !== 'undefined' &&
            dualStreamEngine &&
            typeof dualStreamEngine._decodeAndStoreWaveformProfile === 'function') {
          try {
            const maxBytes = Math.min(audioBlob.size, 4718592);
            const buf = await audioBlob.slice(0, maxBytes).arrayBuffer();
            await dualStreamEngine._decodeAndStoreWaveformProfile(track, key, buf, 250, true, true);
          } catch (_) {}
        }
      }

      const profile = key ? this.audioWaveformProfiles.get(key) : null;
      const hasProfile = Boolean(profile && profile.vocCurve && profile.vocCurve.length >= 80);
      const hopSec = hasProfile ? (profile.hopSec || 0.025) : 0.025;
      const stepMs = Math.round(hopSec * 1000);
      const sylOnset = hasProfile ? (profile.sylOnset || profile.vocAttack) : null;
      const vocMidDb = hasProfile ? profile.vocMidDb : null;
      const thVoc = hasProfile && Number.isFinite(profile.thVoc) ? profile.thVoc : -39.0;

      for (let i = 0; i < reconstructedLines.length; i++) {
        const line = reconstructedLines[i];
        if (!line) continue;
        const nextLine = (i + 1 < reconstructedLines.length) ? reconstructedLines[i + 1] : null;
        let verso = line.verso || line.syllables || [];

        // Comprobar si la línea carece de sílabas o si tiene sílabas apelotonadas (< 155ms entre sílabas consecutivas)
        let hasBunchedSyllables = false;
        let nonMelismaCount = 0;
        for (let s = 0; s < verso.length; s++) {
          if (String(verso[s]?.text || '').trim() === '~') continue;
          nonMelismaCount++;
          if (s > 0 && (Number(verso[s].time) - Number(verso[s - 1].time)) < 155) {
            hasBunchedSyllables = true;
          }
        }

        const lineText = repairSpanishBrokenAccents(String(line.text || (Array.isArray(line.words) ? line.words.join(' ') : '')).trim());
        const wordCount = lineText.split(/\s+/).filter(Boolean).length;
        const needsRetokenization = !Array.isArray(verso) || verso.length === 0 || hasBunchedSyllables || (wordCount >= 3 && nonMelismaCount <= wordCount);

        if (needsRetokenization && lineText) {
          const startMs = Number(line.timeMs) || (verso[0] && Number(verso[0].time)) || 0;
          const nextStartMs = nextLine ? (Number(nextLine.timeMs) || (nextLine.verso?.[0]?.time) || (startMs + 2800)) : (startMs + 3200);
          const tempLineObj = {
            timeSec: startMs / 1000.0,
            elasticOffsetSec: 0,
            text: lineText
          };
          const tempNextObj = {
            timeSec: Math.max((startMs + 600) / 1000.0, nextStartMs / 1000.0),
            elasticOffsetSec: 0,
            text: 'next'
          };
          this._computeAcousticSyllablesForLines(key, [tempLineObj, tempNextObj]);
          if (Array.isArray(tempLineObj.acousticSyllables) && tempLineObj.acousticSyllables.length > 0) {
            line.verso = tempLineObj.acousticSyllables;
            line.syllables = tempLineObj.acousticSyllables;
            line.timeMs = tempLineObj.acousticSyllables[0].time;
            const lastS = tempLineObj.acousticSyllables[tempLineObj.acousticSyllables.length - 1];
            line.endTimeMs = lastS.time + (lastS.dur || 300);
          }
        } else if (hasProfile && sylOnset && Array.isArray(verso) && verso.length > 0) {
          // Si ya es un chart UltraStar bien espaciado, micro-ajustar cada sílaba (±95ms) al pico exacto de ataque vocal del audio
          for (let s = 0; s < verso.length; s++) {
            const syl = verso[s];
            if (!syl || String(syl.text || '').trim() === '~') continue;
            const origT = Number(syl.time) || 0;
            const minAllowedT = (s > 0) ? (Number(verso[s - 1].time) + 155) : Math.max(0, origT - 95);
            const maxAllowedT = (s + 1 < verso.length) ? Math.max(minAllowedT, Number(verso[s + 1].time) - 155) : (origT + 95);
            const fCenter = Math.round(origT / stepMs);
            const fLo = Math.max(0, Math.ceil(Math.max(origT - 95, minAllowedT) / stepMs));
            const fHi = Math.min(sylOnset.length - 1, Math.floor(Math.min(origT + 95, maxAllowedT) / stepMs));
            let bestF = fCenter;
            let bestPeak = -1e9;
            for (let f = fLo; f <= fHi; f++) {
              if (vocMidDb && vocMidDb[f] < thVoc - 3.5) continue;
              const distPenalty = Math.abs(f - fCenter) * 0.18;
              const val = sylOnset[f] - distPenalty;
              if (val > bestPeak) {
                bestPeak = val;
                bestF = f;
              }
            }
            if (bestPeak > 0.6 && bestF >= fLo && bestF <= fHi) {
              syl.time = bestF * stepMs;
            } else if (s > 0 && syl.time < minAllowedT) {
              syl.time = minAllowedT;
            }
          }
        }
      }
      return reconstructedLines;
    }

    _extractTrackVideoId(track) {
      if (!track || track._isPlaceholderVid) return '';
      const rawVid = String(track.videoId || '').replace(/^magic_yt_|^yt_/, '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(rawVid)) return rawVid;
      const rawId = String(track.id || '').replace(/^magic_yt_|^yt_/, '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(rawId)) return rawId;
      const mThumb = String(track.thumbnail || track.cover_url || '').match(/(?:\/vi\/|\/vi_webp\/)([A-Za-z0-9_-]{11})(?:\/|$)/);
      return (mThumb && mThumb[1]) ? mThumb[1] : '';
    }

    _findBuiltInCustomSyncedLyrics(track, trackVid = '') {
      if (!track && !trackVid) return null;
      const vid = String(trackVid || '').trim();
      const rawT = repairSpanishBrokenAccents(String(track?.title || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      const rawA = repairSpanishBrokenAccents(String(track?.artist || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      const combined = `${rawA}${rawT}`;

      for (const entry of CLIENT_CUSTOM_SYNCED_LYRICS_DB) {
        if (vid && (entry.videoId === vid || (Array.isArray(entry.videoIds) && entry.videoIds.includes(vid)))) {
          return { ...entry, _isBuiltInCustom: true, provider: 'custom_curated' };
        }
        if (rawT && entry.keys.some(k => rawT === k || combined === k || combined.includes(k) || (rawT.length >= 12 && rawT.includes(k)))) {
          return { ...entry, _isBuiltInCustom: true, provider: 'custom_curated' };
        }
      }
      return null;
    }

    _prepareSearchFields(track) {
      let rawTitleForSearch = repairSpanishBrokenAccents(String(track?.title || ''));
      let rawArtistForSearch = repairSpanishBrokenAccents(String(track?.artist || '')).replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
      if (rawTitleForSearch.includes(' - ')) {
        const dashParts = rawTitleForSearch.split(' - ');
        const left = dashParts[0].trim();
        const right = dashParts.slice(1).join(' - ').trim();
        const rightIsSuffixTag = /^(?:official|oficial|video|videoclip|audio|lyric|lyrics|letra|live|en vivo|hd|4k|remaster|visualizer)/i.test(right);
        const normLeft = this._normMatch(left);
        const normArt0 = this._normMatch(rawArtistForSearch);
        const artIsGenericOrMatch = !rawArtistForSearch ||
          /^(?:youtube|ultimoscruzados|varios|various|unknown|artista|music)$/i.test(rawArtistForSearch) ||
          (normLeft && normArt0 && (normArt0.includes(normLeft) || normLeft.includes(normArt0)));
        if (left && right && !rightIsSuffixTag && artIsGenericOrMatch) {
          rawArtistForSearch = left;
          rawTitleForSearch = right;
        }
      }
      return {
        rawTitleForSearch,
        rawArtistForSearch,
        cleanTitle: this._cleanSearchTerm(rawTitleForSearch),
        primaryArtist: this._extractPrimaryArtist(rawArtistForSearch),
        fullArtist: this._cleanSearchTerm(rawArtistForSearch),
        isSoundtrackArtist: this._isSoundtrackOrGenericArtist(rawArtistForSearch)
      };
    }

    _dedupeCandidatesList(list) {
      const out = [];
      const seenSig = new Set();
      for (const item of (Array.isArray(list) ? list : [])) {
        if (!item) continue;
        const hasRich = Array.isArray(item.richLines) && item.richLines.length >= 3;
        const s = String(item.syncedLyrics || item.ttml || item.yrc || '').trim();
        const p = String(item.plainLyrics || '').trim();
        if (!hasRich && !s && !p) continue;
        const tType = String(item.timingType || (hasRich ? 'rich' : (s ? 'lrc' : 'plain')));
        const prov = String(item.provider || '').toLowerCase();
        const firstText = hasRich ? String(item.richLines[0]?.text || '').slice(0, 32) : s.slice(0, 64);
        const lenTok = hasRich ? item.richLines.length : (s.length || p.length);
        const sig = `${tType}|${prov}|${Math.round(Number(item.duration) || 0)}|${firstText}|${lenTok}`;
        if (seenSig.has(sig)) continue;
        seenSig.add(sig);
        out.push(item);
      }
      return out;
    }

    _readLyricsRespCacheEntry(cacheKey) {
      try {
        const raw = localStorage.getItem('beatstar_lyrics_resp_v1');
        if (!raw) return null;
        const store = JSON.parse(raw);
        const rec = store && typeof store === 'object' ? store[cacheKey] : null;
        if (!rec || !Array.isArray(rec.items)) return null;
        const TTL_MS = 30 * 24 * 3600 * 1000;
        if (Date.now() - (Number(rec.ts) || 0) > TTL_MS) return null;
        return rec.items;
      } catch (_) {
        return null;
      }
    }

    _writeLyricsRespCacheEntry(cacheKey, items) {
      if (!cacheKey || !Array.isArray(items) || items.length === 0) return;
      try {
        let store = {};
        const raw = localStorage.getItem('beatstar_lyrics_resp_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') store = parsed;
        }
        // Guardar solo los mejores 4 candidatos compactos para no saturar cuota de localStorage
        const compact = items.slice(0, 4).filter(Boolean);
        store[cacheKey] = { ts: Date.now(), items: compact };
        const keys = Object.keys(store);
        if (keys.length > 80) {
          keys
            .sort((a, b) => (Number(store[a]?.ts) || 0) - (Number(store[b]?.ts) || 0))
            .slice(0, keys.length - 65)
            .forEach((k) => { delete store[k]; });
        }
        localStorage.setItem('beatstar_lyrics_resp_v1', JSON.stringify(store));
      } catch (_) {}
    }

    async _fetchCandidatesMultiProvider(track, totalDurationSec = 195, vidQueryParam = '') {
      const f = this._prepareSearchFields(track);
      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
      const durParam = (Number.isFinite(totalDurationSec) && totalDurationSec > 35) ? Math.round(totalDurationSec) : 0;
      const cacheKey = `${(f.cleanTitle || '').toLowerCase().trim()}|${(f.primaryArtist || '').toLowerCase().trim()}|${Math.round(durParam / 8)}`;
      const cachedItems = this._readLyricsRespCacheEntry(cacheKey);
      if (cachedItems && cachedItems.length > 0) {
        return this._dedupeCandidatesList(cachedItems);
      }

      const jobs = [];
      const addJob = (url, timeoutMs) => {
        if (url && !jobs.some(j => j.url === url)) {
          jobs.push({ url, timeoutMs });
        }
      };

      // 1) Una sola llamada compacta al servidor multi-proveedor (evita duplicar trafico en Render)
      if (baseUrl || typeof window.getApiBaseUrl === 'function') {
        const titleParam = f.cleanTitle || f.rawTitleForSearch || track?.title || '';
        const artistParam = f.primaryArtist || f.rawArtistForSearch || track?.artist || '';
        const qCombined = `${f.cleanTitle} ${f.primaryArtist}`.trim();
        addJob(
          `${baseUrl}/api/v1/lyrics?title=${encodeURIComponent(titleParam)}&artist=${encodeURIComponent(artistParam)}${qCombined ? `&q=${encodeURIComponent(qCombined)}` : ''}&duration=${durParam}${vidQueryParam}`,
          5400
        );
      }

      // 2) Fallback directo en cliente a LRCLIB (0 bytes en Render, disponible incluso si el backend esta frio)
      if (durParam > 35 && f.cleanTitle && f.primaryArtist && !f.isSoundtrackArtist) {
        addJob(
          `https://lrclib.net/api/get?track_name=${encodeURIComponent(f.cleanTitle)}&artist_name=${encodeURIComponent(f.primaryArtist)}&duration=${durParam}`,
          3600
        );
      }
      if (!f.isSoundtrackArtist && f.primaryArtist && f.cleanTitle) {
        addJob(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(f.cleanTitle)}&artist_name=${encodeURIComponent(f.primaryArtist)}`,
          3600
        );
      }
      if (f.cleanTitle || f.primaryArtist) {
        addJob(
          `https://lrclib.net/api/search?q=${encodeURIComponent(`${f.cleanTitle} ${f.primaryArtist}`.trim())}`,
          3600
        );
      }
      if (f.cleanTitle) {
        addJob(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(f.cleanTitle)}`,
          3400
        );
      }
      if (f.fullArtist && f.fullArtist.toLowerCase() !== f.primaryArtist.toLowerCase() && !f.isSoundtrackArtist) {
        addJob(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(f.cleanTitle)}&artist_name=${encodeURIComponent(f.fullArtist)}`,
          3400
        );
      }

      const results = await Promise.allSettled(jobs.map(async ({ url, timeoutMs }) => {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const resp = await fetch(url, { signal: ctrl.signal });
          if (!resp || !resp.ok) return [];
          const data = await resp.json();
          if (Array.isArray(data)) return data;
          if (data && (data.richLines || data.syncedLyrics || data.plainLyrics || data.ttml || data.yrc)) return [data];
          return [];
        } catch (_) {
          return [];
        } finally {
          clearTimeout(tid);
        }
      }));

      const collected = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) {
          for (const item of r.value) collected.push(item);
        }
      }
      const deduped = this._dedupeCandidatesList(collected);
      if (deduped.length > 0) {
        this._writeLyricsRespCacheEntry(cacheKey, deduped);
      }
      return deduped;
    }

    async _fetchDurationTargetedCandidates(track, realDurSec, vidQueryParam = '') {
      const durParam = Math.round(Number(realDurSec) || 0);
      if (!track || durParam <= 35) return [];
      const f = this._prepareSearchFields(track);
      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
      const jobs = [];

      if (baseUrl || typeof window.getApiBaseUrl === 'function') {
        jobs.push({
          url: `${baseUrl}/api/v1/lyrics?title=${encodeURIComponent(f.cleanTitle || f.rawTitleForSearch || track.title || '')}&artist=${encodeURIComponent(f.primaryArtist || f.rawArtistForSearch || track.artist || '')}&duration=${durParam}${vidQueryParam}`,
          timeoutMs: 5200
        });
      }
      if (f.cleanTitle && f.primaryArtist && !f.isSoundtrackArtist) {
        jobs.push({
          url: `https://lrclib.net/api/get?track_name=${encodeURIComponent(f.cleanTitle)}&artist_name=${encodeURIComponent(f.primaryArtist)}&duration=${durParam}`,
          timeoutMs: 3600
        });
      }

      const results = await Promise.allSettled(jobs.map(async ({ url, timeoutMs }) => {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const resp = await fetch(url, { signal: ctrl.signal });
          if (!resp || !resp.ok) return [];
          const data = await resp.json();
          if (Array.isArray(data)) return data;
          if (data && (data.richLines || data.syncedLyrics || data.plainLyrics || data.ttml || data.yrc)) return [data];
          return [];
        } catch (_) {
          return [];
        } finally {
          clearTimeout(tid);
        }
      }));

      const collected = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) {
          for (const item of r.value) collected.push(item);
        }
      }
      return this._dedupeCandidatesList(collected);
    }

    _getOrInitTrackState(track) {
      const key = this._makeKey(track);
      let st = this.trackCalibrationState.get(key);
      if (!st) {
        while (this.trackCalibrationState.size > 60) {
          const oldestKey = this.trackCalibrationState.keys().next().value;
          if (!oldestKey || oldestKey === key || oldestKey === this.currentTrackKey) break;
          this.trackCalibrationState.delete(oldestKey);
        }
        st = {
          key,
          track,
          expectedDur: Number(track?.durationSec || 0) || 0,
          actualDur: null,
          lastFetchedDur: 0,
          durationRefetchedFor: 0,
          audioBlob: null,
          dspEnvelope: null,
          nativeLyrics: null,
          nativeLyricsRaw: null,
          nativeChecked: false,
          candidates: null,
          candidatesPromise: null,
          isFallbackOnly: false,
          meta: null
        };
        this.trackCalibrationState.set(key, st);
      } else {
        st.track = track || st.track;
      }
      return st;
    }

    _alignNativeLyricsWithDspIfNeeded(st) {
      const baseNative = Array.isArray(st?.nativeLyricsRaw) && st.nativeLyricsRaw.length >= 4
        ? st.nativeLyricsRaw
        : st?.nativeLyrics;
      if (!Array.isArray(baseNative) || baseNative.length < 4) return null;
      if (!st.nativeLyricsRaw) {
        st.nativeLyricsRaw = baseNative.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      }
      if (!st.dspEnvelope) {
        return st.nativeLyricsRaw.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      }
      const declaredDur = st.actualDur || st.expectedDur || st.dspEnvelope.actualDur || 195;
      const dspRes = this._computeDspAlignment(st.nativeLyricsRaw, declaredDur, st.dspEnvelope);
      const isVadLock = Boolean(dspRes && dspRes.isVerifiedLock);
      const hasSignificantChange = dspRes && Array.isArray(dspRes.lines) && dspRes.lines.length >= 4 &&
        (Math.abs(dspRes.shiftSec) >= (isVadLock ? 0.15 : 0.55) || Math.abs(dspRes.scale - 1.0) >= 0.015);
      const srcLines = hasSignificantChange ? dspRes.lines : st.nativeLyricsRaw;
      const verifiedLines = srcLines.map(l => ({
        ...l,
        words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined,
        _vocalVadVerified: isVadLock,
        _vocalVadShiftSec: hasSignificantChange ? (Number(dspRes.shiftSec) || 0) : 0,
        _vocalVadScore: Number(dspRes?.score) || 0,
        _vocalVadMargin: Number(dspRes?.margin) || 0
      }));
      st.nativeLyrics = verifiedLines;
      return verifiedLines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
    }

    _formatLrcTimeMs(sec) {
      const s = Math.max(0, Number(sec) || 0);
      const totalMs = Math.round(s * 1000);
      const mins = Math.floor(totalMs / 60000);
      const secs = Math.floor((totalMs % 60000) / 1000);
      const ms = totalMs % 1000;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    }

    _serializeLinesToMillimetricLrc(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return '';
      const out = [];
      for (const l of lines) {
        if (!l || l._isPlainOnly || l._isUnalignedPlainLyrics) continue;
        const txt = repairSpanishBrokenAccents(String(l.text || '').trim());
        const tStart = Number(l.timeSec);
        if (!txt || !Number.isFinite(tStart) || tStart < 0) continue;
        const lineTag = `[${this._formatLrcTimeMs(tStart)}]`;
        const words = Array.isArray(l.words) && l.words.length >= 2 ? l.words : null;
        if (words) {
          let body = '';
          let lastEnd = tStart;
          for (let wi = 0; wi < words.length; wi++) {
            const w = words[wi];
            const ws = Math.max(0, Number(w?.timeSec) || tStart);
            const rawWt = String(w?.text ?? '');
            const cleanCore = rawWt.replace(/[<>\[\]\r\n]/g, '');
            if (!cleanCore.trim()) continue;
            const nextW = words[wi + 1];
            const we = (Number.isFinite(Number(w?.endSec)) && Number(w.endSec) > ws + 0.04)
              ? Number(w.endSec)
              : (nextW && Number.isFinite(Number(nextW.timeSec)) ? Math.max(ws + 0.06, Number(nextW.timeSec)) : Math.max(ws + 0.14, Number(l.endTimeSec) || (ws + 0.35)));
            lastEnd = Math.max(lastEnd, we);
            const hasGapBeforeNext = Boolean(nextW && Number.isFinite(Number(nextW.timeSec)) && (Number(nextW.timeSec) - we) >= 0.09);
            if (hasGapBeforeNext) {
              const hasSpace = /\s$/.test(cleanCore);
              body += `<${this._formatLrcTimeMs(ws)}>${cleanCore.trimEnd()}<${this._formatLrcTimeMs(we)}>${hasSpace ? ' ' : ''}`;
            } else {
              body += `<${this._formatLrcTimeMs(ws)}>${cleanCore}`;
            }
          }
          const finalEnd = Math.max(lastEnd, Number(l.endTimeSec) || (tStart + 0.35));
          out.push(`${lineTag}${body}<${this._formatLrcTimeMs(finalEnd)}>`);
        } else {
          const finalEnd = Math.max(tStart + 0.35, Number(l.endTimeSec) || (tStart + 2.4));
          const safeTxt = txt.replace(/[<>\[\]\r\n]/g, '');
          out.push(`${lineTag}<${this._formatLrcTimeMs(tStart)}>${safeTxt}<${this._formatLrcTimeMs(finalEnd)}>`);
        }
      }
      return out.join('\n');
    }

    _readPersistedVoiceStore() {
      try {
        try { localStorage.removeItem('beatstar_karaoke_voice_v7'); } catch (_) {}
        const raw = localStorage.getItem('beatstar_karaoke_voice_v8');
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : {};
      } catch (_) {
        return {};
      }
    }

    _findPersistedVoiceAlignedLyrics(track, expectedDurSec = 0) {
      if (!track) return null;
      const key = this._makeKey(track);
      const vid = this._extractTrackVideoId(track);
      const store = this._readPersistedVoiceStore();
      const entry = store[key] || (vid ? store[`vid:${vid}`] : null);
      if (!entry || typeof entry.lrc !== 'string' || entry.lrc.length < 24 || !entry.isComplete) return null;

      const savedDur = Number(entry.audioDurSec) || 0;
      const expDur = Number(expectedDurSec) || Number(track?.durationSec || 0) || 0;
      if (savedDur > 35 && expDur > 35 && Math.abs(savedDur - expDur) > 3.2) {
        return null;
      }

      const parsed = this.parseLrc(entry.lrc, { track });
      if (!Array.isArray(parsed) || parsed.length < 2) return null;

      const hydrated = parsed.map((l) => {
        const words = Array.isArray(l.words) && l.words.length >= 1
          ? l.words.map((w) => ({
              timeSec: +Number(w.timeSec).toFixed(3),
              endSec: +Math.max(Number(w.timeSec) + 0.06, Number(w.endSec) || (Number(w.timeSec) + 0.28)).toFixed(3),
              text: String(w.text ?? '')
            }))
          : undefined;
        const acousticSyllables = words
          ? words.map((w) => ({
              time: Math.round(w.timeSec * 1000),
              dur: Math.max(60, Math.round((w.endSec - w.timeSec) * 1000)),
              text: w.text
            }))
          : [{ time: Math.round(l.timeSec * 1000), dur: Math.max(120, Math.round(((l.endTimeSec || l.timeSec + 1.5) - l.timeSec) * 1000)), text: l.text }];
        return {
          ...l,
          words,
          hasNativeWordTiming: Boolean(words && words.length >= 2),
          acousticSyllables,
          _voiceSynced: true,
          _whisperRefined: true,
          _hasFullFormantSyllables: true,
          _hasAcousticGeneratedWords: false
        };
      });

      return {
        lines: hydrated,
        meta: {
          audioDurSec: savedDur || expDur || 0,
          shiftSec: Number(entry.shiftSec) || 0,
          slope: Number(entry.slope) || 1.0,
          isPiecewise: Boolean(entry.isPiecewise),
          matchedWords: Number(entry.matchedWords) || 0,
          anchoredLines: Number(entry.anchoredLines) || hydrated.length,
          isComplete: true,
          provider: entry.provider || 'whisper_voice_10ms'
        }
      };
    }

    saveVoiceAlignedToPersistentStore(track, lines, actualDurSec = 0, meta = {}) {
      if (!track || !Array.isArray(lines) || lines.length < 2 || !meta?.isComplete) return false;
      try {
        const lrc = this._serializeLinesToMillimetricLrc(lines);
        if (!lrc || lrc.length < 24) return false;
        const key = this._makeKey(track);
        const vid = this._extractTrackVideoId(track);
        const store = this._readPersistedVoiceStore();
        const record = {
          lrc,
          audioDurSec: Number(actualDurSec) > 10 ? +Number(actualDurSec).toFixed(2) : 0,
          shiftSec: Number(meta.shiftSec) || 0,
          slope: Number(meta.slope) || 1.0,
          isPiecewise: Boolean(meta.isPiecewise),
          matchedWords: Number(meta.matchedWords) || 0,
          anchoredLines: Number(meta.anchoredLines) || lines.length,
          provider: String(meta.provider || 'whisper_voice_10ms'),
          isComplete: true,
          ts: Date.now()
        };
        store[key] = record;
        if (vid) store[`vid:${vid}`] = record;

        const keys = Object.keys(store);
        if (keys.length > 60) {
          keys
            .sort((a, b) => (Number(store[a]?.ts) || 0) - (Number(store[b]?.ts) || 0))
            .slice(0, keys.length - 50)
            .forEach((k) => { delete store[k]; });
        }
        localStorage.setItem('beatstar_karaoke_voice_v8', JSON.stringify(store));
        return true;
      } catch (_) {
        return false;
      }
    }

    applyVoiceAlignedLines(key, alignedLines, meta = {}) {
      if (!key || !Array.isArray(alignedLines) || alignedLines.length === 0) return;
      const curMetaCheck = this.metaCache.get(key) || null;
      const curCachedLines = this.cache.get(key) || [];
      if (this.hasExactSyllableLyrics(curCachedLines, curMetaCheck)) {
        this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
        if (this.currentTrackKey === key) this._syncToolbarUI();
        return;
      }

      // Conservar traducciones ya cargadas para la pista al actualizar los tiempos con la voz real
      const existingLines = (this.currentTrackKey === key && Array.isArray(this.currentLyrics) && this.currentLyrics.length > 0)
        ? this.currentLyrics
        : curCachedLines;
      const transByNorm = new Map();
      for (const el of existingLines) {
        if (!el) continue;
        const n = this._normMatch(el.text || '');
        if (!n) continue;
        if (el.translatedText || (el.translations && Object.keys(el.translations).length > 0)) {
          transByNorm.set(n, {
            translatedText: el.translatedText || '',
            translations: el.translations ? { ...el.translations } : undefined
          });
        }
      }

      const normalizedLines = alignedLines.map((l, idx) => {
        const words = Array.isArray(l.words) && l.words.length >= 1
          ? l.words.map((w) => ({
              timeSec: +Math.max(0, Number(w.timeSec) || 0).toFixed(3),
              endSec: +Math.max((Number(w.timeSec) || 0) + 0.055, Number(w.endSec) || ((Number(w.timeSec) || 0) + 0.24)).toFixed(3),
              text: String(w.text ?? '')
            }))
          : undefined;
        const acousticSyllables = Array.isArray(l.acousticSyllables) && l.acousticSyllables.length > 0
          ? l.acousticSyllables.map(s => ({ ...s }))
          : (words
              ? words.map((w) => ({
                  time: Math.round(w.timeSec * 1000),
                  dur: Math.max(60, Math.round((w.endSec - w.timeSec) * 1000)),
                  text: w.text
                }))
              : undefined);
        const normTxt = this._normMatch(l.text || '');
        const savedTrans = (normTxt && transByNorm.get(normTxt)) || (existingLines[idx] && existingLines[idx].translatedText
          ? { translatedText: existingLines[idx].translatedText, translations: existingLines[idx].translations ? { ...existingLines[idx].translations } : undefined }
          : null);
        return {
          ...l,
          elasticOffsetSec: 0,
          _isPlainOnly: false,
          _isUnalignedPlainLyrics: false,
          _voiceSynced: true,
          _whisperRefined: true,
          _hasAcousticGeneratedWords: false,
          hasNativeWordTiming: Boolean(words && words.length >= 2),
          words,
          acousticSyllables,
          translations: l.translations || (savedTrans ? savedTrans.translations : undefined),
          translatedText: l.translatedText || (savedTrans ? savedTrans.translatedText : undefined)
        };
      });

      const st = this.trackCalibrationState.get(key);
      if (st) {
        st.isFallbackOnly = false;
        if (Number(meta.audioDurSec) > 35) {
          st.actualDur = Number(meta.audioDurSec);
          this.knownAudioDurations.set(key, Number(meta.audioDurSec));
        }
      }

      this.cache.set(key, normalizedLines);
      const prevMeta = this.metaCache.get(key) || {};
      const nextMeta = {
        ...prevMeta,
        timingType: 'syllable',
        provider: meta.provider || prevMeta.provider || 'whisper_voice_10ms',
        isPlain: false,
        isDspAligned: true,
        isVoiceSynced: true,
        isComplete: Boolean(meta.isComplete)
      };
      this.metaCache.set(key, nextMeta);

      const prevVoiceMeta = this.voiceAlignedMeta.get(key);
      this.voiceAlignedMeta.set(key, {
        audioDurSec: Number(meta.audioDurSec) || prevVoiceMeta?.audioDurSec || 0,
        shiftSec: Number(meta.shiftSec) || 0,
        slope: Number(meta.slope) || 1.0,
        isPiecewise: Boolean(meta.isPiecewise),
        matchedWords: Number(meta.matchedWords) || 0,
        anchoredLines: Number(meta.anchoredLines) || normalizedLines.length,
        isComplete: Boolean(meta.isComplete || prevVoiceMeta?.isComplete),
        ts: Date.now()
      });

      if (meta.isComplete) {
        this._voiceSyncStatusMap.set(key, {
          text: 'Voz · Sílabas 10ms',
          state: 'ready',
          ts: Date.now()
        });
      }

      if (this.currentTrackKey === key) {
        this.currentLyrics = normalizedLines.map(l => ({
          ...l,
          words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined,
          acousticSyllables: Array.isArray(l.acousticSyllables) ? l.acousticSyllables.map(s => ({ ...s })) : undefined
        }));
        this.currentMeta = nextMeta;
        this.activeLineIndex = -1;
        this._activeInterludeIdx = -1;
        this.renderLinesToDom();

        const curSec = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine)
          ? dualStreamEngine.getCurrentSongTimeSec()
          : (this._lastSyncAudioSec || 0);
        this.syncTime(curSec, { forceScroll: !this._userDetachedScroll });

        if (this.showTranslation && meta.track) {
          this.ensureTranslationsForCurrent(meta.track).then((applied) => {
            if (applied && this.currentTrackKey === key) this._applyTranslationsToDomOrRerender();
          }).catch(() => {});
        }
      }
    }

    _clearServerVoiceFallbackTimer(key) {
      const tid = this._serverVoiceFallbackTimers.get(key);
      if (tid) {
        clearTimeout(tid);
        this._serverVoiceFallbackTimers.delete(key);
      }
    }

    _launchVoiceSyncIfNeeded(track, key, audioBlob = null, actualDurSec = 0, existingLines = null) {
      if (!track || !key || !this.voiceSyncEngine) return;
      const st = this.trackCalibrationState.get(key);
      const effBlob = (audioBlob instanceof Blob && audioBlob.size >= 40000)
        ? audioBlob
        : (st?.audioBlob instanceof Blob && st.audioBlob.size >= 40000
            ? st.audioBlob
            : (typeof dualStreamEngine !== 'undefined' && dualStreamEngine &&
               dualStreamEngine.currentTrack && this._makeKey(dualStreamEngine.currentTrack) === key &&
               dualStreamEngine.fullTrackBlob instanceof Blob && dualStreamEngine.fullTrackBlob.size >= 40000
                ? dualStreamEngine.fullTrackBlob
                : null));
      const effDur = Number(actualDurSec) > 35
        ? Number(actualDurSec)
        : (st?.actualDur || this.knownAudioDurations.get(key) || Number(track?.durationSec) || 0);

      if (effBlob) {
        this._clearServerVoiceFallbackTimer(key);
      }

      const refLines = Array.isArray(existingLines) && existingLines.length >= 2
        ? existingLines
        : (Array.isArray(this.cache.get(key)) && this.cache.get(key).length >= 2 ? this.cache.get(key) : []);
      const curMeta = this.metaCache.get(key) || null;

      // NO aplicar coordinación automática por voz a letras que ya tienen sílabas exactas de origen
      if (this.hasExactSyllableLyrics(refLines, curMeta)) {
        this._clearServerVoiceFallbackTimer(key);
        this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
        if (this.currentTrackKey === key) this._syncToolbarUI();
        return;
      }

      if (this.isVoiceVerifiedFor(key, effDur)) {
        this._voiceSyncStatusMap.set(key, { text: 'Voz · Sílabas 10ms', state: 'ready', ts: Date.now() });
        if (this.currentTrackKey === key) this._syncToolbarUI();
        return;
      }

      // Verificar primero caché persistente milimétrica v7 para el audio real
      const persisted = this._findPersistedVoiceAlignedLyrics(track, effDur);
      if (persisted && persisted.lines.length >= 2) {
        this.applyVoiceAlignedLines(key, persisted.lines, { ...persisted.meta, track, isComplete: true });
        return;
      }

      // Precalentar los workers Whisper solo cuando realmente se necesita sincronización automática
      if (typeof this.voiceSyncEngine.prewarmWorker === 'function') {
        this.voiceSyncEngine.prewarmWorker();
      }

      const refSig = refLines.length >= 2
        ? `${refLines.length}_${refLines[0]?._isPlainOnly ? 'p' : 's'}_${String(refLines[0]?.text || '').slice(0, 16)}`
        : 'none';

      if (effBlob) {
        const launchSig = `${key}|${effBlob.size}|${refSig}`;
        if (this._voiceLaunchGuard.get(key) === launchSig) return;
        this._voiceLaunchGuard.set(key, launchSig);
        this.voiceSyncEngine.alignOrTranscribeForKaraoke(track, key, effBlob, refLines, effDur).catch(() => {});
        return;
      }

      // Sin blob local (p. ej. reproducción vía yt_bridge): programar respaldo en servidor tras 4.2s si no llega blob
      const vid = this._extractTrackVideoId(track);
      if (vid && this.currentTrackKey === key && !this._serverVoiceFallbackTimers.has(key)) {
        const tid = setTimeout(() => {
          this._serverVoiceFallbackTimers.delete(key);
          if (this.currentTrackKey !== key) return;
          if (this.isVoiceVerifiedFor(key, effDur)) return;
          const curSt = this.trackCalibrationState.get(key);
          if (curSt?.audioBlob instanceof Blob && curSt.audioBlob.size >= 40000) return;
          const latestRef = Array.isArray(this.cache.get(key)) && this.cache.get(key).length >= 2 ? this.cache.get(key) : refLines;
          const srvSig = `${key}|srv:${vid}|${latestRef.length}`;
          if (this._voiceLaunchGuard.get(key) === srvSig) return;
          this._voiceLaunchGuard.set(key, srvSig);
          this.voiceSyncEngine.alignOrTranscribeForKaraoke(track, key, null, latestRef, effDur).catch(() => {});
        }, 4200);
        this._serverVoiceFallbackTimers.set(key, tid);
      }
    }

    async fetchLyricsForTrack(track, totalDurationSec = 0) {
      if (!track) return [];
      track.title = repairSpanishBrokenAccents(track.title || '');
      track.artist = repairSpanishBrokenAccents(track.artist || '');
      const key = this._makeKey(track);
      const st = this._getOrInitTrackState(track);
      if (Number.isFinite(Number(totalDurationSec)) && Number(totalDurationSec) > 35) {
        st.expectedDur = Number(totalDurationSec);
      }

      const targetDurCheck = st.actualDur || this.knownAudioDurations.get(key) || st.expectedDur || 0;
      if (this.isVoiceVerifiedFor(key, targetDurCheck)) {
        return this.cache.get(key).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      }

      // Cargar en 0 ms si ya tenemos la transcripción/alineación vocal milimétrica persistida (v5) para esta duración
      const persistedVoice = this._findPersistedVoiceAlignedLyrics(track, targetDurCheck);
      if (persistedVoice && persistedVoice.lines.length >= 2) {
        this.applyVoiceAlignedLines(key, persistedVoice.lines, { ...persistedVoice.meta, track, isComplete: true });
        return persistedVoice.lines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      }

      if (this.cache.has(key) && !st.isFallbackOnly && !st.dspEnvelope) {
        return this.cache.get(key).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      }
      if (this.inflight.has(key)) return this.inflight.get(key);

      const task = (async () => {
        const trackVid = this._extractTrackVideoId(track);
        const builtIn = this._findBuiltInCustomSyncedLyrics(track, trackVid);
        if (builtIn && builtIn.syncedLyrics) {
          const baseList = Array.isArray(st.candidates) ? st.candidates : [];
          if (!baseList.some(c => c && c._isBuiltInCustom)) {
            st.candidates = [builtIn, ...baseList];
          }
          this.candidatesCache.set(key, st.candidates);
          if (!st.dspEnvelope) {
            const builtInLines = this._pickBestCandidateLines(
              st.candidates,
              st.actualDur || Number(builtIn.duration) || st.expectedDur || 0,
              track,
              null
            );
            if (builtInLines.length > 0 && !builtInLines[0]._isPlainOnly) {
              st.isFallbackOnly = false;
              this.cache.set(key, builtInLines);
              return builtInLines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
            }
          }
        }

        if (!st.nativeChecked) {
          st.nativeChecked = true;
          let nativeLines = await this._tryLoadNativeChartLyrics(track).catch(() => null);
          if (!Array.isArray(nativeLines) || nativeLines.length < 4) {
            const topChartInfo = await this._fetchTopCatalogChartLyricsOrOnsets(track, key).catch(() => null);
            if (topChartInfo && topChartInfo.type === 'lyrics' && Array.isArray(topChartInfo.lines) && topChartInfo.lines.length >= 4) {
              nativeLines = topChartInfo.lines;
              this.studioReferenceMap.set(key, {
                studioDur: Number(topChartInfo.duration) || 195,
                t0: nativeLines[0].timeSec,
                phrases: this._extractVocalPhrasesFromLines(nativeLines, 80),
                parsedLines: nativeLines,
                isBuiltInCustom: true
              });
              this.knownLeadingSilenceMap.set(key, 0);
            }
          }
          st.nativeLyrics = nativeLines;
          st.nativeLyricsRaw = Array.isArray(nativeLines) ? nativeLines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined })) : null;
        }
        if (Array.isArray(st.nativeLyrics) && st.nativeLyrics.length >= 4) {
          const rawNatTiming = this._detectLinesTimingType(st.nativeLyricsRaw || st.nativeLyrics);
          const isNativeExact = this.hasExactSyllableLyrics(st.nativeLyricsRaw || st.nativeLyrics, {
            provider: 'chart_native',
            timingType: rawNatTiming
          });
          const verifiedNative = isNativeExact
            ? (st.nativeLyricsRaw || st.nativeLyrics).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }))
            : this._alignNativeLyricsWithDspIfNeeded(st);
          this._computeAcousticSyllablesForLines(key, verifiedNative);
          const natTiming = this._detectLinesTimingType(verifiedNative, rawNatTiming);
          this.metaCache.set(key, {
            timingType: isNativeExact ? 'syllable' : natTiming,
            provider: 'chart_native',
            attribution: null,
            isPlain: false,
            isDspAligned: Boolean(verifiedNative[0]?._vocalVadVerified),
            isExactSyllableFile: isNativeExact
          });
          if (isNativeExact) {
            this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
          }
          st.isFallbackOnly = false;
          this.cache.set(key, verifiedNative);
          return verifiedNative.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
        }

        const vidQueryParam = trackVid ? `&videoId=${encodeURIComponent(trackVid)}` : '';
        if (!st.candidates && !st.candidatesPromise) {
          const queryDur = st.actualDur ||
                           this.knownAudioDurations.get(key) ||
                           (typeof dualStreamEngine !== 'undefined' && dualStreamEngine ? dualStreamEngine.getRealDurationSec(track) : 0) ||
                           st.expectedDur || 0;
          st.lastFetchedDur = Number(queryDur) > 35 ? Number(queryDur) : 0;
          st.candidatesPromise = this._fetchCandidatesMultiProvider(track, queryDur, vidQueryParam)
            .then((list) => {
              if (Array.isArray(list) && list.length > 0) {
                const merged = builtIn && builtIn.syncedLyrics ? this._dedupeCandidatesList([builtIn, ...list]) : list;
                st.candidates = merged;
                this.candidatesCache.set(key, merged);
              }
              return st.candidates || [];
            })
            .finally(() => {
              st.candidatesPromise = null;
            });
        }

        const cands = st.candidates || (st.candidatesPromise ? await st.candidatesPromise : []);
        const effDur = st.actualDur ||
                       this.knownAudioDurations.get(key) ||
                       (typeof dualStreamEngine !== 'undefined' && dualStreamEngine ? dualStreamEngine.getRealDurationSec(track) : 0) ||
                       st.expectedDur || 0;

        // Si mientras llegaban candidatos ya se completó la sincronización por voz real, respetarla siempre
        if (this.isVoiceVerifiedFor(key, effDur)) {
          return this.cache.get(key).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
        }

        const bestLines = this._pickBestCandidateLines(cands, effDur, track, st.dspEnvelope);
        const isPlainOrEmpty = !Array.isArray(bestLines) || bestLines.length === 0 || Boolean(bestLines[0]._isPlainOnly);
        if (isPlainOrEmpty && this.cache.has(key) && !st.isFallbackOnly) {
          return this.cache.get(key).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
        }
        st.isFallbackOnly = isPlainOrEmpty;
        // Nunca envenenar caché con un resultado vacío
        if (bestLines.length > 0) {
          this.cache.set(key, bestLines);
        }
        return bestLines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      })();

      this.inflight.set(key, task);
      try {
        return await task;
      } finally {
        this.inflight.delete(key);
      }
    }

    _refreshCurrentLyrics(track, key, durationSec = 0) {
      if (this.currentTrackKey !== key) return;
      const st = this.trackCalibrationState.get(key);
      const dur = durationSec ||
                  (st && st.actualDur) ||
                  this.knownAudioDurations.get(key) ||
                  (typeof dualStreamEngine !== 'undefined' && dualStreamEngine ? dualStreamEngine.getRealDurationSec(track) : 0);
      // Nunca pisar una sincronización vocal verificada con candidatos externos sin transcripción real
      if (this.isVoiceVerifiedFor(key, dur)) return;

      const cands = (st && Array.isArray(st.candidates) && st.candidates.length > 0)
        ? st.candidates
        : this.candidatesCache.get(key);
      if (!cands || cands.length === 0) return;

      const lines = this._pickBestCandidateLines(cands, dur, track, st ? st.dspEnvelope : null);
      if (!Array.isArray(lines) || lines.length === 0) return;

      const isPlainOrEmpty = Boolean(lines[0]._isPlainOnly);
      if (isPlainOrEmpty && Array.isArray(this.currentLyrics) && this.currentLyrics.length >= 3 && !this.currentLyrics[0]._isPlainOnly) {
        return;
      }

      if (st) st.isFallbackOnly = isPlainOrEmpty;
      this.cache.set(key, lines);
      this.currentLyrics = lines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
      this.currentMeta = this.metaCache.get(key) || null;
      this.activeLineIndex = -1;
      this._activeInterludeIdx = -1;
      this.renderLinesToDom();

      const curSec = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine)
        ? dualStreamEngine.getCurrentSongTimeSec()
        : (this._lastSyncAudioSec || 0);
      this.syncTime(curSec, { forceScroll: !this._userDetachedScroll });

      if (this.showTranslation) {
        this.ensureTranslationsForCurrent(track).then((applied) => {
          if (applied && this.currentTrackKey === key) this._applyTranslationsToDomOrRerender();
        }).catch(() => {});
      }
    }

    async recalibrateForActualAudio(track, actualDurationSec = 0, audioBlob = null) {
      if (!track) return null;
      const key = this._makeKey(track);
      const st = this._getOrInitTrackState(track);
      const hasNewDifferentBlob = (
        audioBlob instanceof Blob &&
        audioBlob.size >= 40000 &&
        (!st.audioBlob || audioBlob.size !== st.audioBlob.size)
      );

      if (Number.isFinite(actualDurationSec) && actualDurationSec >= 35) {
        st.actualDur = actualDurationSec;
        this.knownAudioDurations.set(key, actualDurationSec);
      }

      if (audioBlob instanceof Blob && audioBlob.size >= 40000) {
        st.audioBlob = audioBlob;
        this._clearServerVoiceFallbackTimer(key);
      }

      if (this.inflight.has(key)) {
        try { await this.inflight.get(key); } catch (_) {}
      }

      // Si esta pista ya tiene letras con sílabas exactas (chart nativo / TTML / YRC / Enhanced LRC),
      // respetar sus tiempos exactos sin decodificar audio ni lanzar Whisper
      const cachedNow = this.cache.get(key);
      const cachedMetaNow = this.metaCache.get(key) || null;
      if (this.hasExactSyllableLyrics(cachedNow, cachedMetaNow)) {
        this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
        if (this.currentTrackKey === key) this._syncToolbarUI();
        return cachedNow;
      }

      if (audioBlob instanceof Blob && audioBlob.size >= 40000) {
        if (!st.dspEnvelope || hasNewDifferentBlob) {
          await this._extractDspEnvelope(audioBlob).then(env => {
            if (env) {
              st.dspEnvelope = env;
              if (env.actualDur > 35) {
                st.actualDur = env.actualDur;
                this.knownAudioDurations.set(key, env.actualDur);
              }
            }
          }).catch(() => {});
        }
      }

      const effDur = st.actualDur || actualDurationSec || this.knownAudioDurations.get(key) || st.expectedDur || 0;

      // Si ya tenemos sincronización vocal completa y verificada para esta duración (y no llegó un blob diferente)
      if (!hasNewDifferentBlob && this.isVoiceVerifiedFor(key, effDur)) {
        return this.cache.get(key);
      }

      // Comprobar caché persistente milimétrica v7 con la duración real del audio
      const persistedVoice = this._findPersistedVoiceAlignedLyrics(track, effDur);
      if (persistedVoice && persistedVoice.lines.length >= 2) {
        this.applyVoiceAlignedLines(key, persistedVoice.lines, { ...persistedVoice.meta, track, isComplete: true });
        return persistedVoice.lines;
      }

      if (!st.nativeChecked) {
        st.nativeChecked = true;
        let nativeLines = await this._tryLoadNativeChartLyrics(track).catch(() => null);
        if (!Array.isArray(nativeLines) || nativeLines.length < 4) {
          const topChartInfo = await this._fetchTopCatalogChartLyricsOrOnsets(track, key).catch(() => null);
          if (topChartInfo && topChartInfo.type === 'lyrics' && Array.isArray(topChartInfo.lines) && topChartInfo.lines.length >= 4) {
            nativeLines = topChartInfo.lines;
          }
        }
        st.nativeLyrics = nativeLines;
        st.nativeLyricsRaw = Array.isArray(nativeLines) ? nativeLines.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined })) : null;
      }

      if (Array.isArray(st.nativeLyrics) && st.nativeLyrics.length >= 4) {
        const rawNatTiming = this._detectLinesTimingType(st.nativeLyricsRaw || st.nativeLyrics);
        const isNativeExact = this.hasExactSyllableLyrics(st.nativeLyricsRaw || st.nativeLyrics, {
          provider: 'chart_native',
          timingType: rawNatTiming
        });
        const verifiedNative = isNativeExact
          ? (st.nativeLyricsRaw || st.nativeLyrics).map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }))
          : this._alignNativeLyricsWithDspIfNeeded(st);
        if (key) {
          this._computeAcousticSyllablesForLines(key, verifiedNative);
        }
        const natTiming = this._detectLinesTimingType(verifiedNative, rawNatTiming);
        this.metaCache.set(key, {
          timingType: isNativeExact ? 'syllable' : natTiming,
          provider: 'chart_native',
          attribution: null,
          isPlain: false,
          isDspAligned: Boolean(verifiedNative[0]?._vocalVadVerified),
          isExactSyllableFile: isNativeExact
        });
        st.isFallbackOnly = false;
        this.cache.set(key, verifiedNative);
        if (isNativeExact) {
          this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
        }
        if (this.currentTrackKey === key) {
          this.currentLyrics = verifiedNative.map(l => ({ ...l, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }));
          this.currentMeta = this.metaCache.get(key) || null;
          this.activeLineIndex = -1;
          this._activeInterludeIdx = -1;
          this.renderLinesToDom();
          this._syncToolbarUI();
          const curSec = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine)
            ? dualStreamEngine.getCurrentSongTimeSec()
            : (this._lastSyncAudioSec || 0);
          this.syncTime(curSec, { forceScroll: !this._userDetachedScroll });
        }
        // Solo lanzar coordinación automática por voz si el archivo nativo NO trae sílabas exactas
        if (!isNativeExact) {
          this._launchVoiceSyncIfNeeded(track, key, st.audioBlob, effDur, verifiedNative);
        }
        return verifiedNative;
      }

      if (!st.candidates) {
        if (st.candidatesPromise) {
          await st.candidatesPromise;
        } else {
          await this.fetchLyricsForTrack(track, effDur);
        }
      }

      // Sincronización automática con duración real: re-consultar si el primer fetch no tenía duración exacta
      if (effDur >= 35 && (!st.durationRefetchedFor || Math.abs(st.durationRefetchedFor - effDur) >= 4.0)) {
        const fetchedOff = !st.lastFetchedDur || Math.abs(st.lastFetchedDur - effDur) >= 4.0;
        const curCands = Array.isArray(st.candidates) ? st.candidates : [];
        const hasCloseSyncedMatch = curCands.some(c => {
          if (!c || c.isCaptionFallback) return false;
          const hasTiming = Boolean((Array.isArray(c.richLines) && c.richLines.length >= 3) || (c.syncedLyrics && String(c.syncedLyrics).includes('[')));
          const d = Number(c.duration) || 0;
          return hasTiming && d >= 35 && Math.abs(d - effDur) <= 3.5;
        });
        if (fetchedOff && (!hasCloseSyncedMatch || st.isFallbackOnly)) {
          st.durationRefetchedFor = effDur;
          const trackVid = this._extractTrackVideoId(track);
          const vidQueryParam = trackVid ? `&videoId=${encodeURIComponent(trackVid)}` : '';
          const fresh = await this._fetchDurationTargetedCandidates(track, effDur, vidQueryParam).catch(() => []);
          if (Array.isArray(fresh) && fresh.length > 0) {
            st.candidates = this._dedupeCandidatesList([...fresh, ...curCands]);
            st.lastFetchedDur = effDur;
            this.candidatesCache.set(key, st.candidates);
          }
        }
      }

      const cands = st.candidates || this.candidatesCache.get(key);
      let recalibrated = null;
      if (Array.isArray(cands) && cands.length > 0) {
        recalibrated = this._pickBestCandidateLines(cands, effDur, track, st.dspEnvelope);
        if (Array.isArray(recalibrated) && recalibrated.length > 0 && !this.isVoiceVerifiedFor(key, effDur)) {
          const isPlainOnly = Boolean(recalibrated[0]._isPlainOnly);
          st.isFallbackOnly = isPlainOnly;
          this.cache.set(key, recalibrated);
          this._refreshCurrentLyrics(track, key, effDur);
        }
      }

      const finalCandidateLines = recalibrated || this.cache.get(key) || [];
      const finalMeta = this.metaCache.get(key) || null;
      if (this.hasExactSyllableLyrics(finalCandidateLines, finalMeta)) {
        this._voiceSyncStatusMap.set(key, { text: 'Sílabas exactas', state: 'ready', ts: Date.now() });
        if (this.currentTrackKey === key) this._syncToolbarUI();
        return finalCandidateLines;
      }

      // Lanzar transcripción neural de la voz real + alineación formántica 100 Hz sílaba a sílaba
      // únicamente cuando la letra no trae ya tiempos exactos sílaba a sílaba
      this._launchVoiceSyncIfNeeded(track, key, st.audioBlob, effDur, finalCandidateLines);
      return recalibrated;
    }

    async fetchAndCalibrateLyricsForBlob(track, audioBlob = null, expectedDurSec = 195) {
      if (!track) return [];
      const key = this._makeKey(track);
      const st = this._getOrInitTrackState(track);
      if (Number(expectedDurSec) > 35) st.expectedDur = Number(expectedDurSec);
      if (audioBlob instanceof Blob && audioBlob.size >= 40000) {
        st.audioBlob = audioBlob;
      }

      const [lines, env] = await Promise.all([
        this.fetchLyricsForTrack(track, expectedDurSec),
        (audioBlob instanceof Blob && audioBlob.size >= 40000 && !st.dspEnvelope)
          ? this._extractDspEnvelope(audioBlob).catch(() => null)
          : Promise.resolve(st.dspEnvelope)
      ]);
      if (env) {
        st.dspEnvelope = env;
        if (env.actualDur > 35) {
          st.actualDur = env.actualDur;
          this.knownAudioDurations.set(key, env.actualDur);
        }
      }

      let finalLines = Array.isArray(lines) ? lines : [];
      const effDurBlob = st.actualDur || expectedDurSec;
      if (!this.isVoiceVerifiedFor(key, effDurBlob) && (!st.nativeLyrics || st.nativeLyrics.length < 4) && Array.isArray(st.candidates) && st.candidates.length > 0 && st.dspEnvelope) {
        const picked = this._pickBestCandidateLines(st.candidates, effDurBlob, track, st.dspEnvelope);
        if (Array.isArray(picked) && picked.length > 0) {
          finalLines = picked;
          this.cache.set(key, finalLines);
        }
      }

      return finalLines.map(l => ({
        ...l,
        words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined
      }));
    }

    getKnownLeadingSilenceForTrack(track) {
      if (!track) return 0;
      const key = this._makeKey(track);
      return this.knownLeadingSilenceMap.get(key) || 0;
    }

    async loadAndRenderTrackLyrics(track, totalDurationSec = 0) {
      if (!track) return;
      const key = this._makeKey(track);
      const isNewTrack = this.currentTrackKey !== key;
      this.currentTrack = track;
      this.currentTrackKey = key;
      this.timeOffsetSec = 0;

      if (isNewTrack) {
        this._cancelScrollAnimation();
        this._isUserManualScrolling = false;
        this._userDetachedScroll = false;
        this._userManualScrollUntil = 0;
        this._userScrollingUntil = 0;
        this._lastRenderedTrackKey = '';
        this._activeInterludeIdx = -1;
        this._clockAnchor = { rawSec: 0, perfMs: 0, trackKey: key, wasPlaying: false };
        this._setFollowBtnVisible(false);
        if (this.voiceSyncEngine && typeof this.voiceSyncEngine.cancelForOtherTrack === 'function') {
          this.voiceSyncEngine.cancelForOtherTrack(key);
        }
      }
      this.autoLeadingSilenceSec = 0;
      this.activeLineIndex = -1;

      const box = document.getElementById('npKaraokeScrollBox');
      if (box) {
        this._bindKaraokeScrollInteraction(box);
        if (this.cache.has(key) && Array.isArray(this.cache.get(key)) && this.cache.get(key).length > 0) {
          this.currentLyrics = this.cache.get(key).map(l => ({
            ...l,
            elasticOffsetSec: 0,
            words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined
          }));
          this.currentMeta = this.metaCache.get(key) || null;
          this.renderLinesToDom();
        } else {
          this.currentLyrics = [];
          this.currentMeta = null;
          this._domRefs = { box, lineEls: [], wordRefsByLine: [], interludes: [], renderedKey: '', renderedSig: '' };
          box.innerHTML = `<div class="np-karaoke-placeholder">Buscando letra y analizando voz...</div>`;
          this._syncToolbarUI();
        }
      }

      const lines = await this.fetchLyricsForTrack(track, totalDurationSec);
      if (this.currentTrackKey !== key) return;
      this.currentLyrics = Array.isArray(lines)
        ? lines.map(l => ({ ...l, elasticOffsetSec: 0, words: Array.isArray(l.words) ? l.words.map(w => ({ ...w })) : undefined }))
        : [];
      this.currentMeta = this.metaCache.get(key) || null;
      this.renderLinesToDom();
      this._syncToolbarUI();

      const curSec = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine)
        ? dualStreamEngine.getCurrentSongTimeSec()
        : (this._lastSyncAudioSec || 0);
      this.syncTime(curSec, { forceScroll: isNewTrack });

      // Lanzar sincronización milimétrica por detección de voz real si ya hay blob (o respaldo servidor para yt_bridge)
      const st = this.trackCalibrationState.get(key);
      const effDur = st?.actualDur || this.knownAudioDurations.get(key) || totalDurationSec || 0;
      this._launchVoiceSyncIfNeeded(track, key, st?.audioBlob || null, effDur, this.currentLyrics);

      if (this.showTranslation && this.currentLyrics.length > 0) {
        this.ensureTranslationsForCurrent(track).then((applied) => {
          if (applied && this.currentTrackKey === key) this._applyTranslationsToDomOrRerender();
        }).catch(() => {});
      }
    }

    _setFollowBtnVisible(visible) {
      const btn = document.getElementById('npKaraokeFollowBtn');
      if (btn) btn.classList.toggle('hidden', !visible);
    }

    _cancelScrollAnimation() {
      if (this._scrollAnim && this._scrollAnim.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this._scrollAnim.rafId);
      }
      this._scrollAnim = { rafId: null, startTop: 0, targetTop: 0, startMs: 0, durMs: 320 };
      this._programmaticScrolling = false;
      if (this._programmaticScrollTimer) {
        clearTimeout(this._programmaticScrollTimer);
        this._programmaticScrollTimer = null;
      }
    }

    _animateScrollTo(box, rawTargetTop, durationMs = 340) {
      if (!box) return;
      const maxTop = Math.max(0, (box.scrollHeight || 0) - (box.clientHeight || 0));
      const targetTop = Math.max(0, Math.min(maxTop, rawTargetTop));
      const startTop = Number(box.scrollTop) || 0;
      const delta = targetTop - startTop;
      if (Math.abs(delta) < 1.5) return;

      this._cancelScrollAnimation();
      this._programmaticScrolling = true;

      if (typeof requestAnimationFrame !== 'function' || durationMs <= 0) {
        box.scrollTop = targetTop;
        this._programmaticScrolling = false;
        return;
      }

      const startMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const dur = Math.max(160, Math.min(520, durationMs));
      const step = (nowMs) => {
        if (!this._programmaticScrolling) return;
        const elapsed = Math.max(0, nowMs - startMs);
        const t = Math.min(1, elapsed / dur);
        // Ease-out cubic suave para lectura móvil cómoda sin rebotes
        const eased = 1 - Math.pow(1 - t, 3);
        box.scrollTop = startTop + delta * eased;
        if (t < 1) {
          this._scrollAnim.rafId = requestAnimationFrame(step);
        } else {
          this._scrollAnim.rafId = null;
          this._programmaticScrollTimer = setTimeout(() => {
            this._programmaticScrolling = false;
          }, 45);
        }
      };
      this._scrollAnim = { rafId: requestAnimationFrame(step), startTop, targetTop, startMs, durMs: dur };
    }

    _scrollElementIntoReadingZone(box, el, instant = false) {
      if (!box || !el) return;
      const viewH = Number(box.clientHeight) || 260;
      const elTop = Number(el.offsetTop) || 0;
      const elH = Number(el.clientHeight) || 44;
      // Posición óptima de lectura karaoke (36% superior, dejando visibilidad amplia de los versos siguientes)
      const targetTop = elTop - (viewH * 0.36) + (elH * 0.5);
      this._animateScrollTo(box, targetTop, instant ? 0 : 340);
    }

    resumeAutoScroll(options = {}) {
      this._isUserManualScrolling = false;
      this._userDetachedScroll = false;
      this._userScrollingUntil = 0;
      this._userManualScrollUntil = 0;
      this._setFollowBtnVisible(false);
      if (options && options.skipScroll) return;

      const box = this._domRefs.box || document.getElementById('npKaraokeScrollBox');
      if (!box) return;
      if (this._activeInterludeIdx >= 0 && this._domRefs.interludes[this._activeInterludeIdx]) {
        this._scrollElementIntoReadingZone(box, this._domRefs.interludes[this._activeInterludeIdx].el, false);
      } else if (this.activeLineIndex >= 0 && this._domRefs.lineEls[this.activeLineIndex]) {
        this._scrollElementIntoReadingZone(box, this._domRefs.lineEls[this.activeLineIndex], false);
      } else {
        this._animateScrollTo(box, 0, 300);
      }
    }

    _bindKaraokeScrollInteraction(box) {
      if (!box || box._karaokeDelegationBound) return;
      box._karaokeDelegationBound = true;
      box._manualScrollSyncBound = true;

      let downX = 0;
      let downY = 0;
      let pointerTracked = false;

      const detachUserScroll = () => {
        if (this._programmaticScrolling) return;
        this._cancelScrollAnimation();
        const isSynced = Array.isArray(this.currentLyrics) && this.currentLyrics.length > 0 && !this.currentLyrics[0]._isPlainOnly;
        if (!isSynced) return;
        this._userDetachedScroll = true;
        this._userScrollingUntil = Date.now() + 4500;
        this._userManualScrollUntil = this._userScrollingUntil;
        this._updateFollowBtnForScrollPosition(box);
      };

      box.addEventListener('wheel', detachUserScroll, { passive: true });
      box.addEventListener('touchstart', () => {
        this._isUserManualScrolling = true;
        this._cancelScrollAnimation();
      }, { passive: true });
      box.addEventListener('touchmove', detachUserScroll, { passive: true });
      box.addEventListener('touchend', () => {
        this._isUserManualScrolling = false;
        if (this._userDetachedScroll) {
          this._userScrollingUntil = Date.now() + 4200;
          this._userManualScrollUntil = this._userScrollingUntil;
        }
      }, { passive: true });
      box.addEventListener('scroll', () => {
        if (!this._programmaticScrolling) {
          const isSynced = Array.isArray(this.currentLyrics) && this.currentLyrics.length > 0 && !this.currentLyrics[0]._isPlainOnly;
          if (isSynced) {
            this._userDetachedScroll = true;
            this._userScrollingUntil = Date.now() + 4200;
            this._userManualScrollUntil = this._userScrollingUntil;
            this._updateFollowBtnForScrollPosition(box);
          }
        }
      }, { passive: true });

      box.addEventListener('pointerdown', (e) => {
        downX = e.clientX ?? 0;
        downY = e.clientY ?? 0;
        pointerTracked = true;
      }, { passive: true });

      box.addEventListener('pointercancel', () => {
        pointerTracked = false;
      }, { passive: true });

      box.addEventListener('click', (e) => {
        const lineEl = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.np-karaoke-line[data-line-idx]')
          : null;
        if (!lineEl || lineEl.classList.contains('plain-line')) return;
        if (pointerTracked) {
          const dx = (e.clientX ?? downX) - downX;
          const dy = (e.clientY ?? downY) - downY;
          pointerTracked = false;
          if (Math.hypot(dx, dy) > 10) return;
        }
        const idx = parseInt(lineEl.getAttribute('data-line-idx'), 10);
        if (Number.isFinite(idx) && window.DiscoverHomeApp && typeof window.DiscoverHomeApp.seekToKaraokeLine === 'function') {
          window.DiscoverHomeApp.seekToKaraokeLine(idx);
        }
      });
    }

    _updateFollowBtnForScrollPosition(box) {
      if (!box || !this._userDetachedScroll) {
        this._setFollowBtnVisible(false);
        return;
      }
      const targetEl = (this._activeInterludeIdx >= 0 && this._domRefs.interludes[this._activeInterludeIdx]?.el) ||
                       (this.activeLineIndex >= 0 && this._domRefs.lineEls[this.activeLineIndex]);
      if (!targetEl) {
        this._setFollowBtnVisible(false);
        return;
      }
      const viewH = Number(box.clientHeight) || 260;
      const idealTop = Math.max(0, (Number(targetEl.offsetTop) || 0) - viewH * 0.36 + (Number(targetEl.clientHeight) || 40) * 0.5);
      const dist = Math.abs((Number(box.scrollTop) || 0) - idealTop);
      this._setFollowBtnVisible(dist > Math.max(68, viewH * 0.28));
    }

    _bindManualScrollSync(box) {
      return this._bindKaraokeScrollInteraction(box);
    }

    _buildGroupedWordHtml(words) {
      // Agrupa sílabas consecutivas de la MISMA palabra dentro de .np-karaoke-word-group (white-space: nowrap)
      // para evitar saltos de línea a mitad de palabra en pantallas móviles.
      const groups = [];
      let currentGroup = [];
      for (let wi = 0; wi < words.length; wi++) {
        const w = words[wi];
        const raw = String(w?.text ?? '');
        if (!raw) continue;
        const leadSpace = /^\s+/.test(raw);
        const trailSpace = /\s+$/.test(raw);
        const core = raw.trim();
        if (!core) {
          if (currentGroup.length > 0) {
            groups.push({ tokens: currentGroup, trailingSpace: true });
            currentGroup = [];
          }
          continue;
        }
        if (leadSpace && currentGroup.length > 0) {
          groups.push({ tokens: currentGroup, trailingSpace: true });
          currentGroup = [];
        }
        currentGroup.push({ wi, core });
        if (trailSpace) {
          groups.push({ tokens: currentGroup, trailingSpace: true });
          currentGroup = [];
        }
      }
      if (currentGroup.length > 0) {
        groups.push({ tokens: currentGroup, trailingSpace: false });
      }

      return groups.map((g, gi) => {
        const inner = g.tokens.map(tok =>
          `<span class="np-karaoke-word" data-widx="${tok.wi}">${escapeHtmlSafe(tok.core)}</span>`
        ).join('');
        const sep = (g.trailingSpace && gi < groups.length - 1) ? ' ' : '';
        return (g.tokens.length > 1)
          ? `<span class="np-karaoke-word-group">${inner}</span>${sep}`
          : `${inner}${sep}`;
      }).join('');
    }

    _computeInterludesForLines(lines) {
      if (!Array.isArray(lines) || lines.length === 0 || lines[0]._isPlainOnly) return [];
      const out = [];
      const firstStart = Number(lines[0].timeSec) || 0;
      if (firstStart >= 4.8) {
        out.push({
          id: 'interlude_intro',
          beforeLineIdx: 0,
          startSec: 0,
          endSec: firstStart,
          label: 'Intro'
        });
      }
      for (let i = 1; i < lines.length; i++) {
        const prev = lines[i - 1];
        const cur = lines[i];
        const prevStart = Number(prev.timeSec) || 0;
        const prevEnd = Number.isFinite(Number(prev.endTimeSec)) ? Number(prev.endTimeSec) : (prevStart + 3.2);
        const curStart = Number(cur.timeSec) || 0;
        const gap = curStart - prevEnd;
        if (gap >= 4.5) {
          out.push({
            id: `interlude_${i}`,
            beforeLineIdx: i,
            startSec: prevEnd,
            endSec: curStart,
            label: 'Instrumental'
          });
        }
      }
      return out;
    }

    _applyTranslationsToDomOrRerender() {
      const box = this._domRefs.box || document.getElementById('npKaraokeScrollBox');
      if (!box || !Array.isArray(this.currentLyrics) || this.currentLyrics.length === 0) return;
      if (this._domRefs.lineEls.length !== this.currentLyrics.length) {
        this.renderLinesToDom();
        return;
      }
      for (let i = 0; i < this.currentLyrics.length; i++) {
        const el = this._domRefs.lineEls[i];
        if (!el) continue;
        const line = this.currentLyrics[i];
        const origNorm = this._normMatch(line.text || '');
        const transNorm = this._normMatch(line.translatedText || '');
        const showSub = Boolean(this.showTranslation && line.translatedText && transNorm && transNorm !== origNorm);
        let subEl = el.querySelector ? el.querySelector('.np-karaoke-subline') : null;
        if (showSub) {
          if (!subEl && typeof document !== 'undefined' && typeof document.createElement === 'function') {
            subEl = document.createElement('span');
            subEl.className = 'np-karaoke-subline';
            el.appendChild(subEl);
          }
          if (subEl) subEl.textContent = line.translatedText;
        } else if (subEl && typeof subEl.remove === 'function') {
          subEl.remove();
        }
      }
    }

    renderLinesToDom() {
      const box = document.getElementById('npKaraokeScrollBox');
      if (!box) return;
      this._bindKaraokeScrollInteraction(box);
      this._syncToolbarUI();

      if (!Array.isArray(this.currentLyrics) || this.currentLyrics.length === 0) {
        this._domRefs = { box, lineEls: [], wordRefsByLine: [], interludes: [], renderedKey: this.currentTrackKey, renderedSig: 'empty' };
        this._setFollowBtnVisible(false);
        const vStatus = this.currentTrackKey ? this._voiceSyncStatusMap.get(this.currentTrackKey) : null;
        if (vStatus && vStatus.state === 'working') {
          box.innerHTML = `<div class="np-karaoke-placeholder">${escapeHtmlSafe(vStatus.text || 'Escuchando y transcribiendo la voz del cantante...')}</div>`;
        } else {
          box.innerHTML = `<div class="np-karaoke-placeholder">No hay letra disponible para esta pista.</div>`;
        }
        return;
      }

      const isPlainOnly = Boolean(this.currentLyrics[0]._isPlainOnly);
      this._lastRenderedTrackKey = this.currentTrackKey;
      const interludes = isPlainOnly ? [] : this._computeInterludesForLines(this.currentLyrics);
      const interludeByBefore = new Map();
      interludes.forEach((inter, idx) => interludeByBefore.set(inter.beforeLineIdx, { ...inter, idx }));

      const htmlParts = [];
      for (let idx = 0; idx < this.currentLyrics.length; idx++) {
        const line = this.currentLyrics[idx];
        const inter = interludeByBefore.get(idx);
        if (inter) {
          htmlParts.push(
            `<div id="karaokeInterlude_${inter.idx}" class="np-karaoke-interlude" data-interlude-idx="${inter.idx}" aria-label="${escapeHtmlSafe(inter.label)}">` +
              `<span class="np-karaoke-interlude-dot"></span>` +
              `<span class="np-karaoke-interlude-dot"></span>` +
              `<span class="np-karaoke-interlude-dot"></span>` +
              `<span class="np-karaoke-interlude-lbl">${escapeHtmlSafe(inter.label)}</span>` +
            `</div>`
          );
        }

        let contentHtml = '';
        if (!isPlainOnly && Array.isArray(line.words) && line.words.length >= 2) {
          contentHtml = this._buildGroupedWordHtml(line.words);
        } else {
          contentHtml = `<span class="np-karaoke-line-text">${escapeHtmlSafe(line.text)}</span>`;
        }

        const origNorm = this._normMatch(line.text || '');
        const transNorm = this._normMatch(line.translatedText || '');
        const showSub = Boolean(this.showTranslation && line.translatedText && transNorm && transNorm !== origNorm);
        const lineCls = isPlainOnly ? 'np-karaoke-line plain-line' : 'np-karaoke-line upcoming';
        const titleAttr = isPlainOnly ? '' : ` title="Toca para ir a ${this._formatMmSs(line.timeSec)}"`;

        htmlParts.push(
          `<div id="karaokeLine_${idx}" class="${lineCls}" data-line-idx="${idx}"${titleAttr}>` +
            `<div class="np-karaoke-main-row">${contentHtml}</div>` +
            (showSub ? `<span class="np-karaoke-subline">${escapeHtmlSafe(line.translatedText)}</span>` : '') +
          `</div>`
        );
      }

      const attr = this.currentMeta && this.currentMeta.attribution;
      if (attr && attr.text) {
        const safeUrl = (attr.url && /^https?:\/\//i.test(attr.url)) ? attr.url : '';
        htmlParts.push(
          safeUrl
            ? `<div class="np-karaoke-attribution"><a href="${escapeHtmlSafe(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtmlSafe(attr.text)}</a></div>`
            : `<div class="np-karaoke-attribution">${escapeHtmlSafe(attr.text)}</div>`
        );
      }

      box.innerHTML = htmlParts.join('');

      // Cachear referencias DOM para actualización a 60 fps con 0 consultas al DOM por fotograma
      const lineEls = new Array(this.currentLyrics.length);
      const wordRefsByLine = new Array(this.currentLyrics.length);
      for (let i = 0; i < this.currentLyrics.length; i++) {
        const el = document.getElementById(`karaokeLine_${i}`);
        lineEls[i] = el || null;
        const line = this.currentLyrics[i];
        if (!isPlainOnly && el && Array.isArray(line.words) && line.words.length >= 2 && typeof el.querySelectorAll === 'function') {
          const spans = el.querySelectorAll('.np-karaoke-word[data-widx]');
          const refs = [];
          for (let s = 0; s < spans.length; s++) {
            const sp = spans[s];
            const wi = parseInt(sp.getAttribute('data-widx'), 10);
            const wObj = line.words[wi];
            if (!wObj) continue;
            const startSec = Number(wObj.timeSec) || Number(line.timeSec) || 0;
            const nextW = line.words[wi + 1];
            const fallbackEnd = nextW
              ? Math.max(startSec + 0.08, Number(nextW.timeSec) || (startSec + 0.28))
              : Math.max(startSec + 0.14, Number(line.endTimeSec) || (startSec + 0.45));
            const endSec = (Number.isFinite(Number(wObj.endSec)) && Number(wObj.endSec) > startSec + 0.04)
              ? Number(wObj.endSec)
              : fallbackEnd;
            refs.push({ el: sp, startSec, endSec, state: 0, lastPct: -1 });
          }
          wordRefsByLine[i] = refs;
        } else {
          wordRefsByLine[i] = null;
        }
      }

      const cachedInterludes = interludes.map((inter, idx) => {
        const el = document.getElementById(`karaokeInterlude_${idx}`);
        const dots = (el && typeof el.querySelectorAll === 'function')
          ? Array.from(el.querySelectorAll('.np-karaoke-interlude-dot'))
          : [];
        return { ...inter, el, dots, litCount: -1 };
      });

      this._domRefs = {
        box,
        lineEls,
        wordRefsByLine,
        interludes: cachedInterludes,
        renderedKey: this.currentTrackKey,
        renderedSig: `${this.currentLyrics.length}_${isPlainOnly ? 'plain' : 'sync'}`
      };
      if (isPlainOnly) this._setFollowBtnVisible(false);
    }

    _getHighResPlaybackSec() {
      const hasEngine = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine);
      const rawSec = hasEngine ? Math.max(0, Number(dualStreamEngine.getCurrentSongTimeSec()) || 0) : (this._lastSyncAudioSec || 0);
      const playing = hasEngine ? Boolean(dualStreamEngine.isPlaying()) : false;
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const a = this._clockAnchor;

      if (
        !a ||
        a.trackKey !== this.currentTrackKey ||
        a.wasPlaying !== playing ||
        Math.abs(rawSec - a.rawSec) > 0.002
      ) {
        this._clockAnchor = { rawSec, perfMs: nowMs, trackKey: this.currentTrackKey, wasPlaying: playing };
        return rawSec;
      }
      if (!playing) return rawSec;
      // Interpolar suavemente entre ticks de audio (~100-250ms en WebView móvil) con tope seguro de 280ms
      const extraSec = Math.min(0.28, Math.max(0, (nowMs - a.perfMs) / 1000));
      return rawSec + extraSec;
    }

    startRealtimeLoop() {
      if (this._rafId || typeof requestAnimationFrame !== 'function') return;
      const tick = () => {
        const modal = document.getElementById('nowPlayingTurntableModal');
        const stage = document.getElementById('npKaraokeStageContainer');
        const isVisible = Boolean(modal && modal.classList.contains('open') && stage && !stage.classList.contains('hidden'));
        if (!isVisible) {
          this._rafId = null;
          return;
        }
        if (typeof dualStreamEngine !== 'undefined' && dualStreamEngine && dualStreamEngine.currentTrack) {
          const sec = this._getHighResPlaybackSec();
          this._renderFrameAtTime(sec, { fromRaf: true });
        }
        this._rafId = requestAnimationFrame(tick);
      };
      this._rafId = requestAnimationFrame(tick);
    }

    stopRealtimeLoop() {
      if (this._rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this._rafId);
      }
      this._rafId = null;
      this._cancelScrollAnimation();
    }

    _resetWordRefsForLine(lineIdx) {
      const refs = this._domRefs.wordRefsByLine && this._domRefs.wordRefsByLine[lineIdx];
      if (!refs) return;
      for (let i = 0; i < refs.length; i++) {
        const r = refs[i];
        if (r.state !== 0 || r.lastPct !== -1) {
          r.el.classList.remove('is-singing', 'is-sung');
          r.el.style.removeProperty('--kp');
          r.state = 0;
          r.lastPct = -1;
        }
      }
    }

    syncTime(currentSec, options = {}) {
      const opts = (typeof options === 'boolean')
        ? { forceScroll: options }
        : (options && typeof options === 'object' ? options : {});
      const sec = Math.max(0, Number(currentSec || 0));
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const playing = (typeof dualStreamEngine !== 'undefined' && dualStreamEngine) ? Boolean(dualStreamEngine.isPlaying()) : false;
      if (opts.forceScroll || Number.isFinite(opts.immediateLineIdx)) {
        this._clockAnchor = { rawSec: sec, perfMs: nowMs, trackKey: this.currentTrackKey, wasPlaying: playing };
      }
      this._renderFrameAtTime(sec, opts);
    }

    _renderFrameAtTime(currentSec, opts = {}) {
      const forceScroll = Boolean(opts.forceScroll);
      const immediateLineIdx = opts.immediateLineIdx;
      const cur = Math.max(0, Number(currentSec || 0));
      this._lastSyncAudioSec = cur;

      if (!Array.isArray(this.currentLyrics) || this.currentLyrics.length === 0) return;
      if (this.currentLyrics[0]._isPlainOnly) return;

      const box = this._domRefs.box || document.getElementById('npKaraokeScrollBox');
      if (box && this._lastRenderedTrackKey !== this.currentTrackKey) {
        this.renderLinesToDom();
      }

      const lookaheadCur = cur + 0.04;
      const interludes = this._domRefs.interludes || [];

      // 1) Comprobar si estamos en una pausa instrumental activa
      let activeInterludeIdx = -1;
      if (!Number.isFinite(immediateLineIdx)) {
        for (let k = 0; k < interludes.length; k++) {
          const inter = interludes[k];
          if (lookaheadCur >= inter.startSec + 0.12 && lookaheadCur < inter.endSec - 0.08) {
            activeInterludeIdx = k;
            break;
          }
        }
      }

      // 2) Determinar la línea vocal activa
      let activeIdx = -1;
      if (Number.isFinite(immediateLineIdx) && immediateLineIdx >= 0 && immediateLineIdx < this.currentLyrics.length) {
        activeIdx = immediateLineIdx;
        activeInterludeIdx = -1;
      } else if (activeInterludeIdx === -1) {
        // Búsqueda lineal/binaria rápida
        let lo = 0;
        let hi = this.currentLyrics.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const tMid = Number(this.currentLyrics[mid].timeSec) || 0;
          if (lookaheadCur >= tMid) {
            activeIdx = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
      }

      // 3) Actualizar indicadores de pausa instrumental (3 puntos progresivos a 60 fps)
      const prevInterludeIdx = this._activeInterludeIdx;
      if (interludes.length > 0) {
        for (let k = 0; k < interludes.length; k++) {
          const inter = interludes[k];
          if (!inter.el) continue;
          const isAct = (k === activeInterludeIdx);
          const isPast = (lookaheadCur >= inter.endSec - 0.08);
          if (prevInterludeIdx !== activeInterludeIdx || forceScroll) {
            inter.el.classList.toggle('active', isAct);
            inter.el.classList.toggle('past', !isAct && isPast);
          }
          if (isAct && inter.dots.length === 3) {
            const prog = Math.max(0, Math.min(1, (cur - inter.startSec) / Math.max(0.5, inter.endSec - inter.startSec)));
            const litCount = prog >= 0.68 ? 3 : (prog >= 0.36 ? 2 : (prog >= 0.05 ? 1 : 0));
            if (inter.litCount !== litCount) {
              inter.litCount = litCount;
              inter.dots[0].classList.toggle('lit', litCount >= 1);
              inter.dots[1].classList.toggle('lit', litCount >= 2);
              inter.dots[2].classList.toggle('lit', litCount >= 3);
            }
          } else if (!isAct && inter.litCount !== 0) {
            inter.litCount = 0;
            for (let d = 0; d < inter.dots.length; d++) inter.dots[d].classList.remove('lit');
          }
        }
      }
      this._activeInterludeIdx = activeInterludeIdx;

      // 4) Actualizar progreso palabra/sílaba a 60 fps en la línea activa (--kp 0% -> 100%)
      const prevActiveIdx = this.activeLineIndex;
      if (prevActiveIdx >= 0 && prevActiveIdx !== activeIdx) {
        this._resetWordRefsForLine(prevActiveIdx);
      }

      if (activeIdx >= 0) {
        const wordRefs = this._domRefs.wordRefsByLine && this._domRefs.wordRefsByLine[activeIdx];
        if (wordRefs && wordRefs.length > 0) {
          for (let wi = 0; wi < wordRefs.length; wi++) {
            const r = wordRefs[wi];
            if (lookaheadCur < r.startSec) {
              if (r.state !== 0 || r.lastPct !== -1) {
                r.el.classList.remove('is-singing', 'is-sung');
                r.el.style.removeProperty('--kp');
                r.state = 0;
                r.lastPct = -1;
              }
            } else if (lookaheadCur >= r.endSec) {
              if (r.state !== 2) {
                r.el.classList.remove('is-singing');
                r.el.classList.add('is-sung');
                r.el.style.removeProperty('--kp');
                r.state = 2;
                r.lastPct = 100;
              }
            } else {
              const span = Math.max(0.06, r.endSec - r.startSec);
              const pct = Math.max(0, Math.min(100, ((lookaheadCur - r.startSec) / span) * 100));
              if (r.state !== 1) {
                r.el.classList.remove('is-sung');
                r.el.classList.add('is-singing');
                r.el.style.setProperty('--kp', `${pct.toFixed(1)}%`);
                r.state = 1;
                r.lastPct = pct;
              } else if (Math.abs(pct - r.lastPct) >= 0.5) {
                r.el.style.setProperty('--kp', `${pct.toFixed(1)}%`);
                r.lastPct = pct;
              }
            }
          }
        }
      }

      // 5) Transición de línea activa / pausa instrumental + auto-scroll suave
      const lineChanged = (activeIdx !== prevActiveIdx) || (activeInterludeIdx !== prevInterludeIdx);
      if (!forceScroll && !lineChanged) return;
      this.activeLineIndex = activeIdx;

      const lineEls = this._domRefs.lineEls || [];
      const effectiveRefIdx = activeIdx >= 0
        ? activeIdx
        : (activeInterludeIdx >= 0 ? (interludes[activeInterludeIdx].beforeLineIdx - 1) : -1);

      for (let i = 0; i < lineEls.length; i++) {
        const el = lineEls[i];
        if (!el) continue;
        const isAct = (activeIdx >= 0 && i === activeIdx);
        const isPast = (!isAct && effectiveRefIdx >= 0 && i <= effectiveRefIdx);
        const isNextUp = (!isAct && !isPast && i === effectiveRefIdx + 1);
        el.classList.toggle('active', isAct);
        el.classList.toggle('past', isPast);
        el.classList.toggle('next-up', isNextUp);
        el.classList.toggle('upcoming', !isAct && !isPast && !isNextUp);
      }

      if (!box) return;
      const nowWall = Date.now();
      if (this._userDetachedScroll && !this._isUserManualScrolling && nowWall >= Math.max(this._userScrollingUntil || 0, this._userManualScrollUntil || 0)) {
        this._userDetachedScroll = false;
        this._setFollowBtnVisible(false);
      }

      const canAutoScroll = forceScroll || (!this._isUserManualScrolling && !this._userDetachedScroll);
      if (!canAutoScroll) {
        this._updateFollowBtnForScrollPosition(box);
        return;
      }
      if (box.offsetParent === null) return;

      if (activeInterludeIdx >= 0 && interludes[activeInterludeIdx]?.el) {
        this._scrollElementIntoReadingZone(box, interludes[activeInterludeIdx].el, false);
      } else if (activeIdx >= 0 && lineEls[activeIdx]) {
        this._scrollElementIntoReadingZone(box, lineEls[activeIdx], false);
      } else {
        this._animateScrollTo(box, 0, 280);
      }
    }
  }


  // =========================================================================
  // 3B. KARAOKE VOICE SYNC ENGINE (WHISPER ONNX PALABRA A PALABRA + STFT 100 Hz
  //     FORMANTES VOCALES MID/SIDE + ALINEACIÓN FORZADA MILIMÉTRICA SÍLABA A SÍLABA)
  // =========================================================================
  class KaraokeVoiceSyncEngine {
    constructor(karaokeService) {
      this.karaokeService = karaokeService;
      this.audioEngine = null;

      this._fft1024Tables = null;
      this._activeDecodedTrackKey = '';
      this._activeDecodedBundle = null;
      this._decodeInflightKey = '';
      this._decodeInflightPromise = null;

      this._whisperWorkers = [];
      this._whisperWorkerBusy = [];
      this._whisperWorkerCallbacks = new Map();
      this._whisperWorkerSeq = 0;
      this._whisperWorkerFailed = false;
      this._whisperStatusListener = null;
      const hwCores = (typeof navigator !== 'undefined' && Number(navigator.hardwareConcurrency)) || 4;
      const isMobileUa = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(String(navigator.userAgent || ''));
      this._whisperWorkerPoolSize = (!isMobileUa && hwCores >= 8) ? 3 : (hwCores >= 4 ? 2 : 1);

      this._whisperJobToken = 0;
      this._activeWhisperTrackKey = '';
      this._activeWhisperPromise = null;
      this._pendingKey = '';
      this._pendingPromise = null;
      this.isTranscribing = false;
    }

    attachAudioEngine(engine) {
      this.audioEngine = engine || null;
    }

    prewarmWorker() {
      if (this._whisperWorkerFailed || typeof Worker !== 'function') return;
      const warmCount = Math.max(1, Math.min(2, this._whisperWorkerPoolSize || 1));
      for (let i = 0; i < warmCount; i++) {
        if (!this._whisperWorkers[i]) {
          this._getOrCreateWhisperWorkerAt(i, null);
        }
      }
    }

    isActiveFor(key) {
      return Boolean(key && (
        (this.isTranscribing && this._activeWhisperTrackKey === key) ||
        (this._pendingKey === key && this._pendingPromise)
      ));
    }

    cancelForOtherTrack(nextKey) {
      if (!nextKey) return;
      if (this._activeWhisperTrackKey && this._activeWhisperTrackKey !== nextKey) {
        this._whisperJobToken++;
        this._cancelWhisperWorkerTasks();
        this._activeWhisperTrackKey = '';
        this.isTranscribing = false;
      }
      if (this._pendingKey && this._pendingKey !== nextKey) {
        this._pendingKey = '';
        this._pendingPromise = null;
      }
    }

    _cancelWhisperWorkerTasks() {
      if (this._whisperWorkerCallbacks && this._whisperWorkerCallbacks.size > 0) {
        for (const [, cb] of this._whisperWorkerCallbacks.entries()) {
          try { cb.resolve(null); } catch (_) {}
        }
        this._whisperWorkerCallbacks.clear();
      }
      if (Array.isArray(this._whisperWorkers)) {
        for (let i = 0; i < this._whisperWorkers.length; i++) {
          const w = this._whisperWorkers[i];
          if (w) {
            try { w.postMessage({ type: 'cancel' }); } catch (_) {}
          }
          if (Array.isArray(this._whisperWorkerBusy)) this._whisperWorkerBusy[i] = false;
        }
      }
    }

    _getFft512Tables() {
      if (this._fft512Tables) return this._fft512Tables;
      const N = 512;
      const half = N >> 1;
      const bitRev = new Uint16Array(N);
      const logN = 9;
      for (let i = 0; i < N; i++) {
        let rev = 0;
        let x = i;
        for (let b = 0; b < logN; b++) {
          rev = (rev << 1) | (x & 1);
          x >>= 1;
        }
        bitRev[i] = rev;
      }
      const cosTab = new Float32Array(half);
      const sinTab = new Float32Array(half);
      for (let k = 0; k < half; k++) {
        const ang = (-2.0 * Math.PI * k) / N;
        cosTab[k] = Math.cos(ang);
        sinTab[k] = Math.sin(ang);
      }
      const hann = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        hann[i] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / (N - 1)));
      }
      this._fft512Tables = { N, half, bitRev, cosTab, sinTab, hann };
      return this._fft512Tables;
    }

    _fft512InPlace(re, im) {
      const { N, bitRev, cosTab, sinTab } = this._getFft512Tables();
      for (let i = 0; i < N; i++) {
        const j = bitRev[i];
        if (j > i) {
          const tr = re[i]; re[i] = re[j]; re[j] = tr;
          const ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
      }
      for (let size = 2; size <= N; size <<= 1) {
        const halfSize = size >> 1;
        const step = N / size;
        for (let i = 0; i < N; i += size) {
          let twIdx = 0;
          for (let j = i; j < i + halfSize; j++) {
            const k = j + halfSize;
            const c = cosTab[twIdx];
            const s = sinTab[twIdx];
            twIdx += step;
            const vr = re[k] * c - im[k] * s;
            const vi = re[k] * s + im[k] * c;
            re[k] = re[j] - vr;
            im[k] = im[j] - vi;
            re[j] += vr;
            im[j] += vi;
          }
        }
      }
    }

    _getFft1024Tables() {
      if (this._fft1024Tables) return this._fft1024Tables;
      const N = 1024;
      const half = N >> 1;
      const bitRev = new Uint16Array(N);
      const logN = 10;
      for (let i = 0; i < N; i++) {
        let rev = 0;
        let x = i;
        for (let b = 0; b < logN; b++) {
          rev = (rev << 1) | (x & 1);
          x >>= 1;
        }
        bitRev[i] = rev;
      }
      const cosTab = new Float32Array(half);
      const sinTab = new Float32Array(half);
      for (let k = 0; k < half; k++) {
        const ang = (-2.0 * Math.PI * k) / N;
        cosTab[k] = Math.cos(ang);
        sinTab[k] = Math.sin(ang);
      }
      const hann = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        hann[i] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / (N - 1)));
      }
      this._fft1024Tables = { N, half, bitRev, cosTab, sinTab, hann };
      return this._fft1024Tables;
    }

    _fft1024InPlace(re, im) {
      const { N, bitRev, cosTab, sinTab } = this._getFft1024Tables();
      for (let i = 0; i < N; i++) {
        const j = bitRev[i];
        if (j > i) {
          const tr = re[i]; re[i] = re[j]; re[j] = tr;
          const ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
      }
      for (let size = 2; size <= N; size <<= 1) {
        const halfSize = size >> 1;
        const step = N / size;
        for (let i = 0; i < N; i += size) {
          let twIdx = 0;
          for (let j = i; j < i + halfSize; j++) {
            const k = j + halfSize;
            const c = cosTab[twIdx];
            const s = sinTab[twIdx];
            twIdx += step;
            const vr = re[k] * c - im[k] * s;
            const vi = re[k] * s + im[k] * c;
            re[k] = re[j] - vr;
            im[k] = im[j] - vi;
            re[j] += vr;
            im[j] += vi;
          }
        }
      }
    }

    /**
     * Decodificación en una sola pasada compartida con KaraokeLyricsService:
     * extrae simultáneamente PCM 16 kHz limpio de voz central (para Whisper ONNX)
     * y el perfil formántico vocal STFT Mid/Side a 100 Hz (10 ms) para alineación silábica.
     */
    async _decodeAudioBlobSinglePass(track, key, audioBlob) {
      if (!(audioBlob instanceof Blob) || audioBlob.size < 40000) return null;
      const blobSize = audioBlob.size;

      if (this._activeDecodedTrackKey === key && this._activeDecodedBundle && this._activeDecodedBundle.blobSize === blobSize) {
        return this._activeDecodedBundle;
      }

      const reqTag = `${key}_${blobSize}`;
      if (this._decodeInflightKey === reqTag && this._decodeInflightPromise) {
        return await this._decodeInflightPromise;
      }

      const decodeTask = (async () => {
        const cachedPcm = window._sharedLastDecodedPcm;
        let decodedBuffer = (cachedPcm && cachedPcm.blobSize === blobSize && cachedPcm.audioBuf && (Date.now() - cachedPcm.ts) < 25000)
          ? cachedPcm.audioBuf
          : null;

        if (!decodedBuffer) {
          let arrayBuf = null;
          try {
            arrayBuf = await audioBlob.arrayBuffer();
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (OfflineCtx) {
              const offCtx = new OfflineCtx(1, 1, 44100);
              decodedBuffer = await Promise.race([
                offCtx.decodeAudioData(arrayBuf),
                new Promise(r => setTimeout(() => r(null), 16000))
              ]);
            } else if (AudioCtx) {
              if (!window._lyricsAnalysisAudioCtx) {
                window._lyricsAnalysisAudioCtx = new AudioCtx({ latencyHint: 'playback' });
                if (window._lyricsAnalysisAudioCtx.state === 'running') {
                  try { window._lyricsAnalysisAudioCtx.suspend().catch(() => {}); } catch (_) {}
                }
                if (typeof window.registerAudioContext === 'function') {
                  window.registerAudioContext(window._lyricsAnalysisAudioCtx);
                }
              }
              decodedBuffer = await Promise.race([
                window._lyricsAnalysisAudioCtx.decodeAudioData(arrayBuf),
                new Promise(r => setTimeout(() => r(null), 16000))
              ]);
            }
          } catch (_) {
            decodedBuffer = null;
          } finally {
            arrayBuf = null;
          }
        }

        if (!decodedBuffer) return null;

        const actualDurSec = decodedBuffer.duration || 0;
        let karaokeDspEnvelope = null;
        if (this.karaokeService && typeof this.karaokeService._computeEnvelopeFromAudioBuffer === 'function') {
          try {
            const st = this.karaokeService._getOrInitTrackState(track);
            if (st && st.dspEnvelope) {
              karaokeDspEnvelope = st.dspEnvelope;
            } else {
              karaokeDspEnvelope = this.karaokeService._computeEnvelopeFromAudioBuffer(decodedBuffer);
              if (karaokeDspEnvelope && st) st.dspEnvelope = karaokeDspEnvelope;
            }
            if (karaokeDspEnvelope && karaokeDspEnvelope.actualDur > 35) {
              if (st) st.actualDur = karaokeDspEnvelope.actualDur;
              this.karaokeService.knownAudioDurations.set(key, karaokeDspEnvelope.actualDur);
            }
          } catch (_) {}
        }

        const mono16k = await this._extract16kHzVocalBandpassMono(decodedBuffer);
        const vocalProfile = await this._extract100HzVocalFormantProfile(decodedBuffer, karaokeDspEnvelope);

        // Liberar AudioBuffer estéreo 44.1/48 kHz inmediatamente para mantener RAM baja en móvil
        if (window._sharedLastDecodedPcm && window._sharedLastDecodedPcm.blobSize === blobSize) {
          window._sharedLastDecodedPcm = null;
        }
        decodedBuffer = null;

        const bundle = { actualDurSec, mono16k, vocalProfile, karaokeDspEnvelope, blobSize };
        this._activeDecodedTrackKey = key;
        this._activeDecodedBundle = bundle;
        return bundle;
      })();

      this._decodeInflightKey = reqTag;
      this._decodeInflightPromise = decodeTask;
      try {
        return await decodeTask;
      } finally {
        if (this._decodeInflightPromise === decodeTask) {
          this._decodeInflightPromise = null;
          this._decodeInflightKey = '';
        }
      }
    }

    /**
     * Extrae PCM mono 16 kHz optimizado para Whisper ONNX:
     * suma Mid (L+R)/2 con anti-aliasing, filtro paso-alto suave a 110 Hz (elimina bombo/subgrave)
     * y atenuación adaptativa suave de acompañamiento estéreo muy abierto sin silenciar jamás voces con reverb.
     */
    async _extract16kHzVocalBandpassMono(audioBuffer) {
      if (!audioBuffer) return null;
      const srcSr = audioBuffer.sampleRate || 44100;
      const targetSr = 16000;
      const hasStereo = audioBuffer.numberOfChannels > 1;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = hasStereo ? audioBuffer.getChannelData(1) : ch0;
      const totalSrc = ch0.length;
      const ratio = srcSr / targetSr;
      const outLen = Math.floor(totalSrc / ratio);
      if (outLen < 4000) return null;

      const midBuf = new Float32Array(outLen);
      const dt = 1.0 / targetSr;
      const rcHp = 1.0 / (2.0 * Math.PI * 110.0);
      const aHp = rcHp / (rcHp + dt);

      let hpM = 0;
      let prevM = 0;
      let envMid = 0.01;
      let envSide = 0.005;
      const envAlpha = 0.004;
      let sumSq = 0;
      let lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      let srcPos = 0;
      const lastValid = totalSrc - 1;

      if (hasStereo) {
        for (let i = 0; i < outLen; i++) {
          if ((i & 131071) === 131071) {
            const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            if (nowMs - lastYieldMs >= 28) {
              await new Promise(r => setTimeout(r, 0));
              lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            }
          }
          const s0 = srcPos | 0;
          srcPos += ratio;
          const s1 = srcPos | 0;
          let mIn;
          let sIn;
          if (s1 - s0 === 3 && s0 + 2 <= lastValid) {
            const l = 0.33333334 * (ch0[s0] + ch0[s0 + 1] + ch0[s0 + 2]);
            const r = 0.33333334 * (ch1[s0] + ch1[s0 + 1] + ch1[s0 + 2]);
            mIn = 0.5 * (l + r);
            sIn = 0.5 * (l - r);
          } else if (s1 - s0 === 2 && s0 + 1 <= lastValid) {
            const l = 0.5 * (ch0[s0] + ch0[s0 + 1]);
            const r = 0.5 * (ch1[s0] + ch1[s0 + 1]);
            mIn = 0.5 * (l + r);
            sIn = 0.5 * (l - r);
          } else {
            const e = s1 > totalSrc ? totalSrc : (s1 > s0 ? s1 : s0 + 1);
            let accL = 0;
            let accR = 0;
            for (let s = s0; s < e && s <= lastValid; s++) {
              accL += ch0[s];
              accR += ch1[s];
            }
            const inv = 1.0 / Math.max(1, e - s0);
            mIn = 0.5 * (accL + accR) * inv;
            sIn = 0.5 * (accL - accR) * inv;
          }

          hpM = aHp * (hpM + mIn - prevM);
          prevM = mIn;

          // Atenuación suave SOLO cuando el acompañamiento estéreo lateral supera con creces la voz central
          const absM = hpM < 0 ? -hpM : hpM;
          const absS = sIn < 0 ? -sIn : sIn;
          envMid += envAlpha * (absM - envMid);
          envSide += envAlpha * (absS - envSide);
          const sideRatio = envSide / (envMid + 1e-4);
          const gentleCenterGain = sideRatio > 1.35
            ? Math.max(0.55, 1.0 - (sideRatio - 1.35) * 0.28)
            : 1.0;

          const outVal = hpM * gentleCenterGain;
          midBuf[i] = outVal;
          sumSq += outVal * outVal;
        }
      } else {
        for (let i = 0; i < outLen; i++) {
          if ((i & 131071) === 131071) {
            const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            if (nowMs - lastYieldMs >= 28) {
              await new Promise(r => setTimeout(r, 0));
              lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            }
          }
          const s0 = srcPos | 0;
          srcPos += ratio;
          const s1 = srcPos | 0;
          let mIn;
          if (s1 - s0 === 3 && s0 + 2 <= lastValid) {
            mIn = 0.33333334 * (ch0[s0] + ch0[s0 + 1] + ch0[s0 + 2]);
          } else if (s1 - s0 === 2 && s0 + 1 <= lastValid) {
            mIn = 0.5 * (ch0[s0] + ch0[s0 + 1]);
          } else {
            const e = s1 > totalSrc ? totalSrc : (s1 > s0 ? s1 : s0 + 1);
            let acc = 0;
            for (let s = s0; s < e && s <= lastValid; s++) acc += ch0[s];
            mIn = acc / Math.max(1, e - s0);
          }
          hpM = aHp * (hpM + mIn - prevM);
          prevM = mIn;
          midBuf[i] = hpM;
          sumSq += hpM * hpM;
        }
      }

      const rms = Math.sqrt(sumSq / Math.max(1, outLen));
      if (rms > 1e-5) {
        const gain = Math.min(7.5, 0.16 / rms);
        for (let i = 0; i < outLen; i++) {
          const v = midBuf[i] * gain;
          midBuf[i] = v > 0.98 ? 0.98 : (v < -0.98 ? -0.98 : v);
        }
      }
      return midBuf;
    }

    /**
     * Analizador Rápido de Formantes Vocales a 100 Hz (10 ms) con:
     * - Fase 1: 3 bandas Mid/Side a 100 Hz (F1 260–950 Hz, F2 950–2900 Hz, Hi >3000 Hz) + flujo de inclinación formántica F1/F2.
     * - Fase 2: STFT Mid/Side 512-pt @ 11.025 kHz a 25 Hz (ventana 46 ms, salto 40 ms — más rápido y 1.56x más nítido que 16 Hz)
     *   con compuerta tonal anti-percusión que rechaza caja/palmas/hi-hats para que las sílabas sigan la voz cantada.
     */
    async _extract100HzVocalFormantProfile(audioBuffer, karaokeEnv = null) {
      if (!audioBuffer) return null;
      const sr = audioBuffer.sampleRate || 44100;
      const hasStereo = audioBuffer.numberOfChannels > 1;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = hasStereo ? audioBuffer.getChannelData(1) : ch0;
      const dur = audioBuffer.duration || (ch0.length / sr);
      if (dur < 4) return null;

      const FRAME_HZ = 100; // 10 ms por frame
      const hopSamples = Math.max(1, Math.round(sr / FRAME_HZ));
      const nFrames = Math.max(40, Math.floor(ch0.length / hopSamples));

      const vocEnergyDb = new Float32Array(nFrames);
      const vowelFlux = new Float32Array(nFrames);
      const sibilantRatio = new Float32Array(nFrames);
      const f1f2Tilt = new Float32Array(nFrames);
      const centerRatioFrames = new Float32Array(nFrames);

      // Fase 1: Envolvente vocal 3 bandas a 100 Hz (F1: 260–950 Hz, F2: 950–2900 Hz, Hi: >2900 Hz) + Side en banda vocal
      const step1 = Math.max(1, Math.round(sr / 22050));
      const sr1 = sr / step1;
      const dt = 1.0 / sr1;
      const aHpForm = (1.0 / (2.0 * Math.PI * 260.0)) / ((1.0 / (2.0 * Math.PI * 260.0)) + dt);
      const aLpF1 = dt / ((1.0 / (2.0 * Math.PI * 950.0)) + dt);
      const aLpForm = dt / ((1.0 / (2.0 * Math.PI * 2900.0)) + dt);

      let hpForm = 0, prevMidForm = 0, lpForm = 0, lpForm2 = 0, lpF1 = 0;
      let hpSide = 0, prevSide = 0, lpSide = 0;
      let globalMidSq = 0;
      let globalSideSq = 0;
      let lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      for (let f = 0; f < nFrames; f++) {
        if ((f & 511) === 511) {
          const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          if (nowMs - lastYieldMs >= 26) {
            await new Promise(r => setTimeout(r, 0));
            lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          }
        }
        const base = f * hopSamples;
        let sumVoc = 0;
        let sumF1 = 0;
        let sumF2 = 0;
        let sumMid = 0;
        let sumSide = 0;
        let sumSib = 0;
        let cnt = 0;
        const limit = Math.min(hopSamples, ch0.length - base);

        for (let i = 0; i < limit; i += step1) {
          const idx = base + i;
          const l = ch0[idx];
          const r = ch1[idx];
          const mid = 0.5 * (l + r);
          const side = hasStereo ? 0.5 * (l - r) : 0;

          hpForm = aHpForm * (hpForm + mid - prevMidForm);
          prevMidForm = mid;
          lpForm = lpForm + aLpForm * (hpForm - lpForm);
          lpForm2 = lpForm2 + aLpForm * (lpForm - lpForm2);
          lpF1 = lpF1 + aLpF1 * (lpForm2 - lpF1);
          const f2Sig = lpForm2 - lpF1;
          const sib = hpForm - lpForm;

          if (hasStereo) {
            hpSide = aHpForm * (hpSide + side - prevSide);
            prevSide = side;
            lpSide = lpSide + aLpForm * (hpSide - lpSide);
            sumSide += lpSide * lpSide;
          }

          sumVoc += lpForm2 * lpForm2;
          sumF1 += lpF1 * lpF1;
          sumF2 += f2Sig * f2Sig;
          sumMid += mid * mid;
          sumSib += sib * sib;
          cnt++;
        }

        globalMidSq += sumMid;
        globalSideSq += sumSide;

        const invCnt = 1.0 / Math.max(1, cnt);
        const rmsVoc = Math.sqrt(sumVoc * invCnt + 1e-12);
        const rmsF1 = Math.sqrt(sumF1 * invCnt + 1e-12);
        const rmsF2 = Math.sqrt(sumF2 * invCnt + 1e-12);
        const rmsSide = Math.sqrt(sumSide * invCnt + 1e-12);
        const rmsSib = Math.sqrt(sumSib * invCnt + 1e-12);
        const centerFocus = Math.max(0.45, Math.min(4.0, rmsVoc / (rmsSide * 0.72 + 0.0004)));
        centerRatioFrames[f] = rmsVoc / (rmsVoc + rmsSide * 0.90 + 0.0005);
        vocEnergyDb[f] = 20 * Math.log10(rmsVoc) + 3.6 * Math.log2(centerFocus);
        sibilantRatio[f] = rmsSib / (rmsVoc + 0.0005);
        f1f2Tilt[f] = Math.log((rmsF2 + 1e-5) / (rmsF1 + 1e-5));
      }

      const subLen = Math.max(1, (nFrames + 3) >> 2);
      const sortedVoc = new Float32Array(subLen);
      for (let i = 0, f = 0; i < subLen; i++, f += 4) {
        sortedVoc[i] = vocEnergyDb[f < nFrames ? f : (nFrames - 1)];
      }
      sortedVoc.sort();
      const p88Voc = sortedVoc[Math.floor(subLen * 0.88)] || -20;
      const thVoc = Math.max(-40.0, p88Voc - 15.0);

      for (let f = 4; f + 3 < nFrames; f++) {
        if (vocEnergyDb[f] < thVoc - 5.5) continue;
        const prevDip = Math.min(vocEnergyDb[f - 3], vocEnergyDb[f - 2], vocEnergyDb[f - 1]);
        const curPeak = Math.max(vocEnergyDb[f], vocEnergyDb[f + 1]);
        const rise = Math.max(0, curPeak - prevDip);
        const consRelease = Math.max(0, sibilantRatio[f - 2] - sibilantRatio[f]) * 3.6;
        // Transición formántica F1/F2 a 10 ms: detecta sílabas con consonantes suaves (m, n, l, r) sin caída fuerte de volumen
        const tiltDelta = Math.abs(f1f2Tilt[f + 1] - f1f2Tilt[f - 2]);
        const tiltCue = Math.min(2.8, Math.max(0, tiltDelta - 0.14) * 2.1);
        const localMax = (vocEnergyDb[f] >= vocEnergyDb[f - 1] && vocEnergyDb[f] >= vocEnergyDb[f + 1]) ? 1.15 : 0;
        // Atenuar transitorios puramente percusivos (caja/clap/hi-hat): pico brusco de banda alta junto con subida
        const sibSpike = Math.max(0, sibilantRatio[f] - sibilantRatio[f - 2]);
        const percussiveDamp = (sibilantRatio[f] > 1.05 && sibSpike > 0.38) ? 0.35 : (sibilantRatio[f] > 1.45 ? 0.45 : 1.0);
        vowelFlux[f] = (rise + consRelease + tiltCue + localMax) * percussiveDamp;
      }

      // Fase 2: STFT 512-pt @ 11.025 kHz a 25 Hz (ventana 46.4 ms, salto 40 ms -> 1.56x mayor nitidez silábica y menos CPU)
      const SAL_HZ = 25;
      const { N: fftN, hann } = this._getFft512Tables();
      const decim = Math.max(1, Math.round(sr / 11025));
      const sr11 = sr / decim;
      const binHz = sr11 / fftN;
      const maxBin = Math.min((fftN >> 1) - 4, Math.ceil(4800 / binHz));
      const nSalFrames = Math.max(10, Math.floor(dur * SAL_HZ));
      const salHopSrc = sr / SAL_HZ;
      const useStereoCenterMask = Boolean(hasStereo && globalSideSq > globalMidSq * 0.022);
      const vadCurvePre = (karaokeEnv && karaokeEnv.vadCurve && karaokeEnv.vadCurve.length > 0) ? karaokeEnv.vadCurve : null;
      const vadHzPre = (karaokeEnv && karaokeEnv.frameHz) ? karaokeEnv.frameHz : 20;

      const formantBandEdgesHz = [220, 380, 580, 850, 1200, 1650, 2200, 2850, 3550];
      const formantBandBins = new Int16Array(formantBandEdgesHz.length);
      for (let b = 0; b < formantBandEdgesHz.length; b++) {
        formantBandBins[b] = Math.max(2, Math.min(maxBin, Math.round(formantBandEdgesHz[b] / binHz)));
      }
      const harmBinLo = Math.max(2, Math.round(170 / binHz));
      const harmBinHi = Math.min(maxBin, Math.round(2700 / binHz));
      const hiSplashLo = Math.min(maxBin, Math.round(3150 / binHz));
      const hiSplashHi = Math.min(maxBin, Math.round(4800 / binHz));

      const salFormantFlux = new Float32Array(nSalFrames);
      const salHarmDb = new Float32Array(nSalFrames).fill(-60);
      const salTonalGate = new Float32Array(nSalFrames).fill(0.5);
      const curFormant = new Float32Array(8);
      const prevFormant = new Float32Array(8);
      let prevFormantValid = false;
      let prevSalHarmDb = -60;
      const reBuf = new Float32Array(fftN);
      const imBuf = new Float32Array(fftN);
      const cMag = new Float32Array(maxBin + 8);
      const prefMag = new Float32Array(maxBin + 10);
      const halfSpanSrc = Math.floor((fftN * decim) * 0.5);
      const skipEnergyCut = thVoc - 6.5;

      for (let sf = 0; sf < nSalFrames; sf++) {
        if ((sf & 255) === 255) {
          const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          if (nowMs - lastYieldMs >= 26) {
            await new Promise(r => setTimeout(r, 0));
            lastYieldMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          }
        }

        const f100 = Math.min(nFrames - 1, Math.round((sf / SAL_HZ) * FRAME_HZ));
        const eNow100 = vocEnergyDb[f100];
        let skipByVad = false;
        if (vadCurvePre && eNow100 < thVoc - 2.5) {
          const vIdx = Math.min(vadCurvePre.length - 1, Math.round((sf / SAL_HZ) * vadHzPre));
          if (vadCurvePre[vIdx] < 0.14) skipByVad = true;
        }
        if (eNow100 < skipEnergyCut || skipByVad) {
          prevFormantValid = false;
          prevSalHarmDb = -60;
          salTonalGate[sf] = 0.25;
          continue;
        }

        const centerSrc = Math.round((sf + 0.5) * salHopSrc);
        const startSrc = Math.max(0, Math.min(ch0.length - fftN * decim - 1, centerSrc - halfSpanSrc));
        if (startSrc < 0 || startSrc + fftN * decim >= ch0.length) continue;

        if (decim === 4) {
          for (let i = 0; i < fftN; i++) {
            const idx0 = startSrc + (i << 2);
            const l = 0.25 * (ch0[idx0] + ch0[idx0 + 1] + ch0[idx0 + 2] + ch0[idx0 + 3]);
            const r = 0.25 * (ch1[idx0] + ch1[idx0 + 1] + ch1[idx0 + 2] + ch1[idx0 + 3]);
            const w = hann[i];
            reBuf[i] = 0.5 * (l + r) * w;
            imBuf[i] = useStereoCenterMask ? (0.5 * (l - r) * w) : 0;
          }
        } else if (decim === 2) {
          for (let i = 0; i < fftN; i++) {
            const idx0 = startSrc + (i << 1);
            const l = 0.5 * (ch0[idx0] + ch0[idx0 + 1]);
            const r = 0.5 * (ch1[idx0] + ch1[idx0 + 1]);
            const w = hann[i];
            reBuf[i] = 0.5 * (l + r) * w;
            imBuf[i] = useStereoCenterMask ? (0.5 * (l - r) * w) : 0;
          }
        } else {
          for (let i = 0; i < fftN; i++) {
            const idx = startSrc + i * decim;
            const l = ch0[idx];
            const r = ch1[idx];
            const w = hann[i];
            reBuf[i] = 0.5 * (l + r) * w;
            imBuf[i] = useStereoCenterMask ? (0.5 * (l - r) * w) : 0;
          }
        }

        this._fft512InPlace(reBuf, imBuf);

        cMag[0] = 0;
        prefMag[0] = 0;
        const magLim = maxBin + 4;
        for (let k = 1; k <= magLim; k++) {
          const nk = fftN - k;
          const mRe = 0.5 * (reBuf[k] + reBuf[nk]);
          const mIm = 0.5 * (imBuf[k] - imBuf[nk]);
          const magM = Math.sqrt(mRe * mRe + mIm * mIm);
          let val = magM;
          if (useStereoCenterMask) {
            const sRe = 0.5 * (imBuf[k] + imBuf[nk]);
            const sIm = -0.5 * (reBuf[k] - reBuf[nk]);
            const magS = Math.sqrt(sRe * sRe + sIm * sIm);
            const panGain = Math.max(0.0, 1.0 - 1.38 * (magS / (magM + 1e-7)));
            val = magM * panGain * Math.sqrt(panGain);
          }
          cMag[k] = val;
          prefMag[k + 1] = prefMag[k] + val;
        }

        // Prominencia armónica vocal rápida (picos espectrales estrechos sobre el piso local en 170–2700 Hz,
        // saltando los hombros k-1/k+1 del lóbulo Hann para separar armónicos vocales reales del ruido de percusión)
        let peakSum = 0;
        let peakCnt = 0;
        let totalHarmBand = 1e-6;
        for (let k = harmBinLo; k <= harmBinHi; k++) {
          const cur = cMag[k];
          totalHarmBand += cur;
          if (cur > cMag[k - 1] && cur >= cMag[k + 1]) {
            const l0 = k > 5 ? (k - 5) : 1;
            const l1 = k > 2 ? (k - 2) : 1;
            const r0 = k + 2 < magLim ? (k + 2) : magLim;
            const r1 = k + 5 < magLim ? (k + 5) : magLim;
            const lCnt = Math.max(0, l1 - l0 + 1);
            const rCnt = Math.max(0, r1 - r0 + 1);
            const bg = ((lCnt > 0 ? (prefMag[l1 + 1] - prefMag[l0]) : 0) + (rCnt > 0 ? (prefMag[r1 + 1] - prefMag[r0]) : 0)) / Math.max(1, lCnt + rCnt);
            const prom = cur - 1.65 * bg;
            if (prom > 1e-4) {
              peakSum += prom;
              peakCnt++;
            }
          }
        }
        const harmStrength = peakCnt > 0 ? (peakSum / Math.sqrt(peakCnt + 2)) : 0;
        const rawHarmDb = harmStrength > 1e-5 ? (20.0 * Math.log10(harmStrength + 1e-5)) : -60;

        // Compuerta tonal anti-percusión normalizada por ancho de banda:
        // la voz cantada concentra energía en pocos armónicos altos (tonalFrac alto, splashRatio bajo),
        // mientras que cajas, palmas y platos presentan espectro plano con alta energía en 3.15–4.8 kHz.
        const harmBinCount = Math.max(1, harmBinHi - harmBinLo + 1);
        const hiSplashCount = Math.max(1, hiSplashHi - hiSplashLo + 1);
        const harmAvg = totalHarmBand / harmBinCount;
        const hiSplashAvg = hiSplashHi > hiSplashLo ? ((prefMag[hiSplashHi + 1] - prefMag[hiSplashLo]) / hiSplashCount) : 0;
        const splashRatio = hiSplashAvg / (harmAvg + 1e-6);
        const tonalFrac = peakSum / (totalHarmBand + 1e-5);
        let tonalGate = 1.0;
        if (splashRatio > 0.45 && tonalFrac < 0.22) {
          tonalGate = Math.max(0.06, 1.0 - (splashRatio - 0.35) * 1.45);
        } else if (tonalFrac < 0.10) {
          tonalGate = Math.max(0.14, tonalFrac / 0.10 * 0.55);
        } else if (splashRatio > 0.72 && tonalFrac < 0.34) {
          tonalGate = Math.max(0.18, 1.0 - (splashRatio - 0.60) * 1.15);
        }
        const harmDbNow = tonalGate < 0.45 ? Math.max(-60, rawHarmDb - (1.0 - tonalGate) * 16.0) : rawHarmDb;
        salHarmDb[sf] = harmDbNow;
        salTonalGate[sf] = tonalGate;

        // Flujo espectral coseno de 8 bandas formánticas vocales (220–3550 Hz) ponderado por compuerta tonal
        let formNormSq = 0;
        for (let b = 0; b < 8; b++) {
          const b0 = formantBandBins[b];
          const b1 = Math.max(b0, formantBandBins[b + 1]);
          let bSum = 0;
          for (let k = b0; k <= b1; k++) bSum += cMag[k];
          const vLog = Math.log1p(bSum * 0.55);
          curFormant[b] = vLog;
          formNormSq += vLog * vLog;
        }
        if (formNormSq > 1e-6) {
          const invN = 1.0 / Math.sqrt(formNormSq);
          let dot = 0;
          for (let b = 0; b < 8; b++) {
            curFormant[b] *= invN;
            if (prevFormantValid) dot += curFormant[b] * prevFormant[b];
          }
          const cosDist = prevFormantValid ? Math.max(0, 1.0 - Math.min(1.0, dot)) : 0.14;
          const harmRise = prevFormantValid ? Math.max(0, harmDbNow - prevSalHarmDb) : Math.max(0, Math.min(8, harmDbNow + 32));
          salFormantFlux[sf] = (cosDist * 24.0 + Math.min(4.6, harmRise * 0.48)) * tonalGate;
          for (let b = 0; b < 8; b++) prevFormant[b] = curFormant[b];
          prevFormantValid = true;
        } else {
          prevFormantValid = false;
        }
        prevSalHarmDb = harmDbNow;
      }

      // Interpolar suavemente a 100 Hz (10 ms) y modular vowelFlux con compuerta tonal anti-percusión
      const vocalFormantFlux = new Float32Array(nFrames);
      const vocalHarmonicDb = new Float32Array(nFrames).fill(-60);
      const vocalTonalGate = new Float32Array(nFrames).fill(0.5);
      const validHarm = [];
      for (let sf = 0; sf < nSalFrames; sf++) {
        if (salHarmDb[sf] > -55) validHarm.push(salHarmDb[sf]);
      }
      validHarm.sort((a, b) => a - b);
      const p85Harm = validHarm.length > 10 ? validHarm[Math.floor(validHarm.length * 0.85)] : -14;
      const thHarmDb = Math.max(-44, p85Harm - 16.5);

      for (let f = 0; f < nFrames; f++) {
        const pos = (f / FRAME_HZ) * SAL_HZ;
        const s0 = Math.max(0, Math.min(nSalFrames - 1, Math.floor(pos)));
        const s1 = Math.min(nSalFrames - 1, s0 + 1);
        const frac = pos - s0;
        vocalFormantFlux[f] = salFormantFlux[s0] * (1 - frac) + salFormantFlux[s1] * frac;
        vocalHarmonicDb[f] = salHarmDb[s0] * (1 - frac) + salHarmDb[s1] * frac;
        const tg = salTonalGate[s0] * (1 - frac) + salTonalGate[s1] * frac;
        vocalTonalGate[f] = tg;
        vowelFlux[f] *= (0.12 + 0.88 * tg);
      }

      // Curva unificada vocalProb [0..1] a 100 Hz + detección de islas vocales reales
      const vadCurve = (karaokeEnv && karaokeEnv.vadCurve && karaokeEnv.vadCurve.length > 0) ? karaokeEnv.vadCurve : null;
      const vadOffset = (karaokeEnv && karaokeEnv.vadOffset && karaokeEnv.vadOffset.length > 0) ? karaokeEnv.vadOffset : null;
      const vadHz = (karaokeEnv && karaokeEnv.frameHz) ? karaokeEnv.frameHz : 20;
      const vocalProb = new Float32Array(nFrames);
      for (let f = 0; f < nFrames; f++) {
        const eScore = Math.max(0, Math.min(1, (vocEnergyDb[f] - (thVoc - 5.5)) / 14.0));
        const hScore = Math.max(0, Math.min(1, (vocalHarmonicDb[f] - (thHarmDb - 4.0)) / 14.0));
        const cScore = Math.max(0, Math.min(1, (centerRatioFrames[f] - 0.30) / 0.35));
        const tBoost = 0.20 + 0.80 * vocalTonalGate[f];
        if (vadCurve) {
          const vPos = (f / FRAME_HZ) * vadHz;
          const v0 = Math.max(0, Math.min(vadCurve.length - 1, Math.floor(vPos)));
          const v1 = Math.min(vadCurve.length - 1, v0 + 1);
          const vFrac = vPos - v0;
          const vadVal = vadCurve[v0] * (1 - vFrac) + vadCurve[v1] * vFrac;
          vocalProb[f] = eScore <= 0.02
            ? (vadVal * 0.20)
            : Math.min(1.0, (vadVal * 0.44 + eScore * 0.20 + hScore * 0.25 + cScore * 0.11) * tBoost);
        } else {
          vocalProb[f] = Math.min(1.0, (eScore * 0.40 + hScore * 0.40 + cScore * 0.20) * tBoost);
        }
      }

      const vocalIslands = [];
      const minIslandFrames = Math.round(0.28 * FRAME_HZ);
      const maxGapFrames = Math.round(0.22 * FRAME_HZ);
      let inIsland = false;
      let islandStartF = 0;
      let silentGapF = 0;
      let voicedInIsland = 0;

      for (let f = 0; f < nFrames; f++) {
        const isVoiced = vocalProb[f] >= 0.45 && vocEnergyDb[f] >= thVoc - 2.0 && vocalHarmonicDb[f] >= thHarmDb - 2.5;
        if (isVoiced) {
          if (!inIsland) {
            inIsland = true;
            islandStartF = f;
            voicedInIsland = 1;
          } else {
            voicedInIsland++;
          }
          silentGapF = 0;
        } else if (inIsland) {
          silentGapF++;
          if (silentGapF >= maxGapFrames) {
            const islandEndF = f - silentGapF;
            if ((islandEndF - islandStartF) >= minIslandFrames && voicedInIsland >= Math.round(0.18 * FRAME_HZ)) {
              vocalIslands.push({
                startSec: +(islandStartF / FRAME_HZ).toFixed(3),
                endSec: +(islandEndF / FRAME_HZ).toFixed(3)
              });
            }
            inIsland = false;
            silentGapF = 0;
            voicedInIsland = 0;
          }
        }
      }
      if (inIsland && (nFrames - 1 - islandStartF) >= minIslandFrames) {
        vocalIslands.push({
          startSec: +(islandStartF / FRAME_HZ).toFixed(3),
          endSec: +((nFrames - 1) / FRAME_HZ).toFixed(3)
        });
      }

      return {
        frameHz: FRAME_HZ,
        nFrames,
        hopSec: 1 / FRAME_HZ,
        vocEnergyDb,
        vowelFlux,
        vocalFormantFlux,
        vocalHarmonicDb,
        vocalTonalGate,
        thHarmDb,
        centerRatioFrames,
        vadCurve,
        vadOffset,
        vadHz,
        vocalProb,
        thVoc,
        vocalIslands,
        firstVocalSec: vocalIslands.length > 0 ? vocalIslands[0].startSec : 0,
        hasFormantProfile: true
      };
    }

    _extractFast100HzVocalProfileFromMono16k(mono16k) {
      if (!(mono16k instanceof Float32Array) || mono16k.length < 16000) return null;
      const sr = 16000;
      const FRAME_HZ = 100;
      const hop = Math.round(sr / FRAME_HZ);
      const nFrames = Math.floor(mono16k.length / hop);
      if (nFrames < 40) return null;

      const vocEnergyDb = new Float32Array(nFrames);
      const vowelFlux = new Float32Array(nFrames);
      const dt = 1.0 / sr;
      const rcHp = 1.0 / (2.0 * Math.PI * 260.0);
      const aHp = rcHp / (rcHp + dt);
      const rcLp = 1.0 / (2.0 * Math.PI * 3000.0);
      const aLp = dt / (rcLp + dt);

      let hp = 0, prevIn = 0, lp1 = 0, lp2 = 0;
      for (let f = 0; f < nFrames; f++) {
        const base = f * hop;
        let sumSq = 0;
        for (let i = 0; i < hop; i++) {
          const x = mono16k[base + i];
          hp = aHp * (hp + x - prevIn);
          prevIn = x;
          lp1 = lp1 + aLp * (hp - lp1);
          lp2 = lp2 + aLp * (lp1 - lp2);
          sumSq += lp2 * lp2;
        }
        vocEnergyDb[f] = 20 * Math.log10(Math.sqrt(sumSq / hop + 1e-12));
      }

      const sorted = Array.from(vocEnergyDb).sort((a, b) => a - b);
      const p92 = sorted[Math.floor(sorted.length * 0.92)] || -20;
      const thVoc = Math.max(-40.0, p92 - 14.0);

      for (let f = 4; f + 3 < nFrames; f++) {
        if (vocEnergyDb[f] < thVoc - 3.0) continue;
        const prevDip = Math.min(vocEnergyDb[f - 3], vocEnergyDb[f - 2], vocEnergyDb[f - 1]);
        const curPeak = Math.max(vocEnergyDb[f], vocEnergyDb[f + 1]);
        const rise = Math.max(0, curPeak - prevDip);
        const localMax = (vocEnergyDb[f] >= vocEnergyDb[f - 1] && vocEnergyDb[f] >= vocEnergyDb[f + 1]) ? 1.2 : 0;
        vowelFlux[f] = rise + localMax;
      }

      const entryTh = p92 - 11.0;
      let firstVocalSec = 0;
      let run = 0;
      for (let f = 0; f < nFrames; f++) {
        if (vocEnergyDb[f] >= entryTh) {
          run++;
          if (run >= 35) {
            firstVocalSec = +((f - run + 1) / FRAME_HZ).toFixed(3);
            break;
          }
        } else {
          run = 0;
        }
      }

      return {
        frameHz: FRAME_HZ,
        nFrames,
        hopSec: 1 / FRAME_HZ,
        vocEnergyDb,
        vowelFlux,
        thVoc,
        vocalIslands: [],
        firstVocalSec,
        hasFormantProfile: false
      };
    }

    _detectLanguageHintForTrack(track, referenceLines = []) {
      const sampleParts = [String(track?.title || ''), String(track?.artist || '')];
      if (Array.isArray(referenceLines) && referenceLines.length > 0) {
        for (let i = 0; i < Math.min(10, referenceLines.length); i++) {
          sampleParts.push(String(referenceLines[i]?.text || ''));
        }
      }
      const txt = sampleParts.join(' ');
      if (/[áéíóúñÁÉÍÓÚÑ¡¿]/.test(txt)) return 'spanish';
      const lower = txt.toLowerCase();
      const esHits = (lower.match(/\b(el|la|los|las|de|del|que|por|para|con|sin|como|cuando|donde|amor|corazon|noche|vida|alma|siempre|nunca|todo|nada|quiero|eres|tengo|contigo|conmigo|tiempo|siento|voy|estoy|aqui|asi|pero|mas|muy|porque)\b/g) || []).length;
      if (esHits >= 2) return 'spanish';
      const enHits = (lower.match(/\b(the|and|you|that|with|have|this|from|your|love|heart|night|never|always|feel|know|want|baby|yeah|gonna|wanna|don't|can't)\b/g) || []).length;
      if (enHits >= 3) return 'english';
      return 'auto';
    }

    _isUnalignedPlainLyrics(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return false;
      return Boolean(lines[0]?._isPlainOnly || lines[0]?._isUnalignedPlainLyrics || !Number.isFinite(Number(lines[0]?.timeSec)));
    }

    _getOrCreateWhisperWorkerAt(slotIdx = 0, onStatus = null) {
      if (this._whisperWorkerFailed || typeof Worker !== 'function') return null;
      const safeSlot = Math.max(0, Math.min(Math.max(0, (this._whisperWorkerPoolSize || 1) - 1), Number(slotIdx) || 0));
      if (!Array.isArray(this._whisperWorkers)) this._whisperWorkers = [];
      if (!Array.isArray(this._whisperWorkerBusy)) this._whisperWorkerBusy = [];
      if (this._whisperWorkers[safeSlot]) {
        if (onStatus) this._whisperStatusListener = onStatus;
        return this._whisperWorkers[safeSlot];
      }
      try {
        const worker = new Worker('./whisper_worker.js?v=110.0', { type: 'module' });
        if (!this._whisperWorkerCallbacks) this._whisperWorkerCallbacks = new Map();
        if (!Number.isFinite(this._whisperWorkerSeq)) this._whisperWorkerSeq = 0;

        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.type === 'status' || msg.type === 'ready' || msg.type === 'progress') {
            if (safeSlot === 0 && typeof this._whisperStatusListener === 'function' && msg.message) {
              this._whisperStatusListener(msg.message);
            }
            return;
          }
          const cbId = msg.id || msg.reqId;
          if (cbId && this._whisperWorkerCallbacks && this._whisperWorkerCallbacks.has(cbId)) {
            const cb = this._whisperWorkerCallbacks.get(cbId);
            this._whisperWorkerCallbacks.delete(cbId);
            if (msg.type === 'error' || msg.type === 'window_error') {
              cb.reject(new Error(msg.message || 'Whisper worker error'));
            } else {
              cb.resolve(msg);
            }
          } else if (msg.type === 'error') {
            if (safeSlot === 0) {
              this._whisperWorkerFailed = true;
              if (this._whisperWorkerCallbacks) {
                for (const [, cb] of this._whisperWorkerCallbacks.entries()) {
                  try { cb.reject(new Error(msg.message || 'Whisper init failed')); } catch (_) {}
                }
                this._whisperWorkerCallbacks.clear();
              }
            } else {
              this._whisperWorkerPoolSize = Math.max(1, safeSlot);
              this._whisperWorkers[safeSlot] = null;
              this._whisperWorkerBusy[safeSlot] = false;
              try { worker.terminate(); } catch (_) {}
            }
          }
        };

        worker.onerror = (err) => {
          if (safeSlot === 0) {
            this._whisperWorkerFailed = true;
            if (this._whisperWorkerCallbacks) {
              for (const [, cb] of this._whisperWorkerCallbacks.entries()) {
                try { cb.reject(new Error(err?.message || 'Whisper worker crashed')); } catch (_) {}
              }
              this._whisperWorkerCallbacks.clear();
            }
          } else {
            this._whisperWorkerPoolSize = Math.max(1, safeSlot);
          }
          try { worker.terminate(); } catch (_) {}
          this._whisperWorkers[safeSlot] = null;
          this._whisperWorkerBusy[safeSlot] = false;
        };

        this._whisperWorkers[safeSlot] = worker;
        this._whisperWorkerBusy[safeSlot] = false;
        if (onStatus) this._whisperStatusListener = onStatus;
        worker.postMessage({ type: 'preload' });
        return worker;
      } catch (_) {
        if (safeSlot === 0) this._whisperWorkerFailed = true;
        else this._whisperWorkerPoolSize = Math.max(1, safeSlot);
        return null;
      }
    }

    _transcribeWindowViaWorker(pcm16kSlice, windowStartSec, language = 'auto', onStatus = null, preferredSlot = -1, returnTimestamps = true) {
      return new Promise((resolve) => {
        const poolSize = Math.max(1, this._whisperWorkerPoolSize || 1);
        let chosenSlot = 0;
        if (preferredSlot >= 0 && preferredSlot < poolSize && !this._whisperWorkerBusy[preferredSlot]) {
          chosenSlot = preferredSlot;
        } else {
          let foundIdle = -1;
          for (let s = 0; s < poolSize; s++) {
            if (!this._whisperWorkerBusy[s]) {
              foundIdle = s;
              break;
            }
          }
          chosenSlot = foundIdle >= 0 ? foundIdle : 0;
        }

        let worker = this._getOrCreateWhisperWorkerAt(chosenSlot, onStatus);
        if (!worker && chosenSlot > 0) {
          chosenSlot = 0;
          worker = this._getOrCreateWhisperWorkerAt(0, onStatus);
        }
        if (!worker) {
          resolve(null);
          return;
        }
        if (onStatus) this._whisperStatusListener = onStatus;
        this._whisperWorkerBusy[chosenSlot] = true;
        const reqId = `kv_${++this._whisperWorkerSeq}_${Date.now()}`;
        const copyPcm = new Float32Array(pcm16kSlice);
        const windowEndSec = +(windowStartSec + copyPcm.length / 16000).toFixed(3);
        const releaseSlot = () => {
          if (Array.isArray(this._whisperWorkerBusy)) this._whisperWorkerBusy[chosenSlot] = false;
        };
        const timer = setTimeout(() => {
          if (this._whisperWorkerCallbacks && this._whisperWorkerCallbacks.has(reqId)) {
            this._whisperWorkerCallbacks.delete(reqId);
            releaseSlot();
            resolve(null);
          }
        }, 32000);

        this._whisperWorkerCallbacks.set(reqId, {
          resolve: (res) => {
            clearTimeout(timer);
            releaseSlot();
            resolve(res);
          },
          reject: () => {
            clearTimeout(timer);
            releaseSlot();
            resolve(null);
          }
        });

        try {
          worker.postMessage(
            {
              type: 'transcribe_window',
              id: reqId,
              reqId,
              pcm16k: copyPcm,
              startSec: windowStartSec,
              windowStartSec,
              endSec: windowEndSec,
              language,
              languageHint: language,
              returnTimestamps
            },
            [copyPcm.buffer]
          );
        } catch (_) {
          clearTimeout(timer);
          this._whisperWorkerCallbacks.delete(reqId);
          releaseSlot();
          resolve(null);
        }
      });
    }

    async _transcribeWindowViaServerPcm(pcm16kSlice, windowStartSec, language = 'auto', track = null) {
      if (!pcm16kSlice || pcm16kSlice.length < 4000) return null;
      try {
        const bytes = new Uint8Array(pcm16kSlice.buffer, pcm16kSlice.byteOffset, pcm16kSlice.byteLength);
        const CHUNK = 0x8000;
        let binary = '';
        for (let i = 0; i < bytes.length; i += CHUNK) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + CHUNK)));
        }
        const pcm16kBase64 = btoa(binary);
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 28000);
        const resp = await fetch(`${baseUrl}/api/v1/lyrics/transcribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            pcm16kBase64,
            sampleRate: 16000,
            startSec: windowStartSec,
            language,
            title: track?.title || '',
            artist: track?.artist || ''
          })
        });
        clearTimeout(tid);
        if (!resp || !resp.ok) return null;
        const data = await resp.json();
        if (data && Array.isArray(data.words) && data.words.length > 0) {
          return {
            words: data.words,
            rawChunks: Array.isArray(data.rawChunks) ? data.rawChunks : [],
            text: data.text || '',
            tsMode: data.tsMode || 'segment',
            startSec: windowStartSec,
            endSec: +(windowStartSec + pcm16kSlice.length / 16000).toFixed(3)
          };
        }
      } catch (_) {}
      return null;
    }

    async _transcribeViaServerVideoId(track, language = 'auto') {
      if (!track || !this.karaokeService) return null;
      const vid = this.karaokeService._extractTrackVideoId(track);
      if (!vid) return null;
      try {
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 45000);
        const resp = await fetch(`${baseUrl}/api/v1/lyrics/transcribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            videoId: vid,
            language,
            title: track?.title || '',
            artist: track?.artist || ''
          })
        });
        clearTimeout(tid);
        if (!resp || !resp.ok) return null;
        return await resp.json();
      } catch (_) {
        return null;
      }
    }

    /**
     * Planificador rápido de ventanas vocales de 28.0s (paso 26.0s, solape limpio de 2.0s):
     * Aprovecha al 100% la ventana nativa de 30s del encoder Whisper (35–40% menos pasadas).
     * - Con letra de referencia (`forAlignment`): prioriza playhead + 3 anclas repartidas (~72%, ~36%, ~88%)
     *   para converger en ~3–4s en canciones uniformes, o barrer todas las ventanas si hay cortes/deriva.
     * - Transcripción pura (sin letra externa): orden estrictamente secuencial desde el playhead
     *   para mostrar el primer minuto en ~2s y completar la canción entera en 6–7 ventanas.
     */
    _findActiveVocalWindowsForWhisper(vocalProfile, totalDurSec, prioritySec = 0, options = {}) {
      // Ventanas de 16.0s para alineacion (2.3x-2.8x mas rapidas en Whisper ONNX y timestamps mas precisos)
      const isAlign = Boolean(options && options.forAlignment);
      const winLenSec = isAlign ? 16.0 : 24.0;
      const stepSec = isAlign ? 14.5 : 22.0;
      const maxDur = Math.min(Math.max(12, totalDurSec), 480);
      const rawWindows = [];

      const hasRefSpan = Boolean(
        options &&
        options.forAlignment &&
        Number.isFinite(Number(options.refStartSec)) &&
        Number.isFinite(Number(options.refEndSec)) &&
        Number(options.refEndSec) > Number(options.refStartSec) + 12.0
      );

      const islands = Array.isArray(vocalProfile?.vocalIslands) ? vocalProfile.vocalIslands : [];
      const firstSubstantialIsland = islands.find(isl => ((isl.endSec || 0) - (isl.startSec || 0)) >= 1.0);
      const firstVocSecEff = firstSubstantialIsland
        ? Math.max(0, firstSubstantialIsland.startSec - 1.2)
        : (vocalProfile && Number.isFinite(vocalProfile.firstVocalSec) && vocalProfile.firstVocalSec >= 3.0
            ? Math.max(0, vocalProfile.firstVocalSec - 1.5)
            : 0);

      let scanStart = 0;
      if (hasRefSpan) {
        const refStartTight = Math.max(0, Number(options.refStartSec) - 2.0);
        scanStart = Math.max(0, Math.min(maxDur - winLenSec, Math.min(refStartTight, firstVocSecEff > 0 ? firstVocSecEff : refStartTight)));
      } else {
        scanStart = Math.max(0, Math.min(maxDur - winLenSec, firstVocSecEff));
      }
      const scanEnd = maxDur;

      if (vocalProfile && vocalProfile.vocEnergyDb) {
        const fps = vocalProfile.frameHz || 100;
        const nFrames = vocalProfile.nFrames || vocalProfile.vocEnergyDb.length;
        const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
        const vDb = vocalProfile.vocEnergyDb;
        const vProb = vocalProfile.vocalProb;
        const minFrames = Math.round(0.32 * fps);
        const looseCandidates = [];

        let curSec = scanStart;
        while (curSec < scanEnd - 1.2 && looseCandidates.length < 24) {
          const endSec = Math.min(scanEnd, curSec + winLenSec);
          const f0 = Math.max(0, Math.floor(curSec * fps));
          const f1 = Math.min(nFrames - 1, Math.ceil(endSec * fps));
          let voicedFrames = 0;
          for (let f = f0; f <= f1; f++) {
            const okE = vDb[f] >= thVoc - 1.8;
            const okP = vProb ? vProb[f] >= 0.36 : vDb[f] >= thVoc + 1.2;
            if (okE && okP) voicedFrames++;
          }
          const winObj = { startSec: +curSec.toFixed(2), endSec: +endSec.toFixed(2), voicedFrames };
          if (voicedFrames >= minFrames) rawWindows.push(winObj);
          if (voicedFrames >= Math.round(0.18 * fps)) looseCandidates.push(winObj);
          if (endSec >= scanEnd - 0.5) break;
          curSec += stepSec;
        }
        if (rawWindows.length < 2 && looseCandidates.length > rawWindows.length) {
          rawWindows.length = 0;
          for (const w of looseCandidates) rawWindows.push(w);
        }
      }

      if (rawWindows.length === 0) {
        for (let t = scanStart; t < scanEnd - 1.0 && rawWindows.length < 22; t += stepSec) {
          const endT = Math.min(scanEnd, t + winLenSec);
          rawWindows.push({ startSec: +t.toFixed(2), endSec: +endT.toFixed(2), voicedFrames: 100 });
          if (endT >= scanEnd - 0.5) break;
        }
      }

      if (rawWindows.length <= 1) return rawWindows;

      let prioIdx = 0;
      if (prioritySec > 3) {
        const found = rawWindows.findIndex(w => prioritySec >= w.startSec - 2.0 && prioritySec <= w.endSec + 2.0);
        if (found >= 0) prioIdx = found;
      }

      const nWin = rawWindows.length;
      const picked = new Set();
      const ordered = [];
      const addIdx = (idx) => {
        const c = Math.max(0, Math.min(nWin - 1, idx));
        if (!picked.has(c)) {
          picked.add(c);
          ordered.push(rawWindows[c]);
        }
      };

      if (options && options.forAlignment) {
        // Oleada 1: playhead actual + ancla lejana para bloqueo instantáneo
        addIdx(prioIdx);
        const anchorFrac = prioIdx > nWin * 0.55 ? 0.22 : 0.72;
        addIdx(Math.round((nWin - 1) * anchorFrac));
        // Oleada 2: verificación central y final para confirmar uniformidad en 3–4 cubetas repartidas
        const midFrac = prioIdx > nWin * 0.55 ? 0.62 : 0.36;
        addIdx(Math.round((nWin - 1) * midFrac));
        addIdx(Math.round((nWin - 1) * 0.88));
        // Resto de ventanas si hay deriva no lineal o cortes
        for (let i = prioIdx + 1; i < nWin; i++) addIdx(i);
        for (let i = 0; i < prioIdx; i++) addIdx(i);
      } else {
        // Transcripción pura: estrictamente secuencial desde el playhead para mostrar versos en ~2s
        for (let i = prioIdx; i < nWin; i++) addIdx(i);
        for (let i = 0; i < prioIdx; i++) addIdx(i);
      }
      return ordered;
    }

    /**
     * Refinador acústico a 100 Hz (10 ms) cuando una ventana Whisper cayó de DTW 'word' a modo segmento:
     * recorta silencios instrumentales y distribuye palabras usando CDF de formantes vocales Mid/Side.
     */
    _refineWhisperChunksWithVocalProfile(rawChunks, vocalProfile, actualDurSec = 195, winStartSec = -1) {
      if (!Array.isArray(rawChunks) || rawChunks.length === 0) return [];
      if (!vocalProfile || !vocalProfile.vocEnergyDb) return [];

      const fps = vocalProfile.frameHz || 100;
      const vDb = vocalProfile.vocEnergyDb;
      const vFlux = vocalProfile.vowelFlux;
      const vForm = vocalProfile.vocalFormantFlux;
      const vProb = vocalProfile.vocalProb;
      const hasForm = Boolean(vForm && vForm.length >= vDb.length);
      const nF = vDb.length;
      const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
      const trimTh = thVoc - 1.5;

      const isSustainedVocalFrame = (f) => {
        if (vDb[f] < trimTh) return false;
        if (vProb && vProb.length >= nF) return vProb[f] >= 0.36 || vDb[f] >= thVoc + 3.0;
        return vDb[f] >= thVoc - 0.8;
      };

      const outWords = [];
      let prevEndSec = 0;

      for (let ci = 0; ci < rawChunks.length; ci++) {
        const ch = rawChunks[ci];
        if (!ch) continue;
        const toks = Array.isArray(ch.tokens) && ch.tokens.length > 0
          ? ch.tokens
          : String(ch.text || '').trim().split(/\s+/).filter(Boolean);
        if (toks.length === 0) continue;

        const chRawStart = Number(ch.startSec) || 0;
        const isWinEdgeChunk = Boolean(ci === 0 && winStartSec >= 0 && Math.abs(chRawStart - winStartSec) <= 0.28);
        const rawStart = Math.max(prevEndSec, chRawStart);
        const rawEnd = Math.min(actualDurSec > 5 ? actualDurSec : 9999, Math.max(rawStart + 0.14, Number(ch.endSec) || (rawStart + 1.2)));
        let f0 = Math.max(0, Math.min(nF - 1, Math.floor(rawStart * fps)));
        let f1 = Math.max(f0, Math.min(nF - 1, Math.ceil(rawEnd * fps)));

        if (f1 - f0 >= Math.round(0.45 * fps)) {
          const minRunF = Math.max(4, Math.round(0.08 * fps));
          let firstVoiced = -1;
          let lastVoiced = -1;
          let run = 0;
          for (let f = f0; f <= f1; f++) {
            if (isSustainedVocalFrame(f)) {
              run++;
              if (run >= minRunF) {
                if (firstVoiced === -1) firstVoiced = f - minRunF + 1;
                lastVoiced = f;
              }
            } else {
              run = 0;
            }
          }
          if (firstVoiced !== -1 && lastVoiced - firstVoiced >= Math.round(0.26 * fps)) {
            f0 = Math.max(f0, firstVoiced - 1);
            f1 = Math.min(f1, lastVoiced + 2);
          }
        }

        const chunkDurSec = (f1 - f0) / fps;
        const isOverlongInterior = Boolean(!isWinEdgeChunk && toks.length >= 4 && chunkDurSec > Math.max(6.2, toks.length * 0.62 + 1.5));
        const shouldCheckEdgeGap = Boolean(isWinEdgeChunk && toks.length >= 3 && chunkDurSec >= Math.max(2.6, toks.length * 0.34));
        let trimmedEdgeGap = false;
        if (shouldCheckEdgeGap || isOverlongInterior) {
          const gapDbTh = thVoc + 0.8;
          const isGapFrame = (f) => {
            if (vDb[f] < gapDbTh) return true;
            if (vProb && vProb.length >= nF && vProb[f] < 0.30) return true;
            return false;
          };
          const minNeededRem = Math.max(isOverlongInterior ? 2.0 : 1.5, toks.length * (isOverlongInterior ? 0.28 : 0.25));
          const maxSkipSec = isOverlongInterior
            ? Math.min(chunkDurSec - minNeededRem, (chunkDurSec - Math.max(6.2, toks.length * 0.62 + 1.5)) + 2.8)
            : Math.min(3.6, chunkDurSec * 0.44, chunkDurSec - minNeededRem);
          const fScanEnd = Math.min(f1 - Math.round(1.3 * fps), f0 + Math.round(Math.max(0, maxSkipSec) * fps));
          const minGapF = Math.round((isOverlongInterior ? 0.52 : 0.32) * fps);
          let gapRun = 0;
          let bestReentryF = -1;
          for (let f = f0; f <= fScanEnd; f++) {
            if (isGapFrame(f)) {
              gapRun++;
            } else {
              if (gapRun >= minGapF) {
                let postOk = 0;
                const lim = Math.min(f1, f + Math.round(0.45 * fps));
                for (let k = f; k < lim; k++) {
                  if (!isGapFrame(k)) postOk++;
                }
                if (postOk >= Math.round(0.30 * fps)) bestReentryF = f;
              }
              gapRun = 0;
            }
          }
          if (bestReentryF > f0 + Math.round(0.35 * fps)) {
            const remDurSec = (f1 - bestReentryF) / fps;
            if (remDurSec >= minNeededRem) {
              f0 = Math.max(f0, bestReentryF - 2);
              trimmedEdgeGap = true;
            }
          }
        }

        const trimStartSec = Math.max(prevEndSec, f0 / fps);
        const trimEndSec = Math.max(trimStartSec + 0.12, f1 / fps);

        if (toks.length === 1) {
          outWords.push({
            text: toks[0],
            startSec: +trimStartSec.toFixed(3),
            endSec: +trimEndSec.toFixed(3),
            isWinStartEdge: isWinEdgeChunk,
            isSegStart: true,
            isSegEnd: true,
            fromSegmentMode: true
          });
          prevEndSec = trimEndSec;
          continue;
        }

        const M = Math.max(2, f1 - f0 + 1);
        const cdf = new Float32Array(M + 1);
        const vHarm = vocalProfile.vocalHarmonicDb;
        const thH = Number.isFinite(vocalProfile.thHarmDb) ? vocalProfile.thHarmDb : -30;
        for (let m = 0; m < M; m++) {
          const fAbs = f0 + m;
          const e = vDb[fAbs];
          const rawF = vFlux ? (vFlux[fAbs] || 0) : 0;
          const formF = hasForm ? (vForm[fAbs] || 0) : rawF;
          const effFlux = hasForm ? (formF * 0.68 + Math.min(6.0, rawF) * 0.32) : rawF;
          const harmOk = !vHarm || vHarm[fAbs] >= thH - 3.5;
          const act = (e >= trimTh && harmOk)
            ? (0.85 + Math.min(3.0, (e - trimTh) * 0.22) + Math.min(2.8, effFlux * 0.44))
            : (e >= trimTh ? 0.28 : 0.02);
          cdf[m + 1] = cdf[m] + act;
        }
        const totAct = cdf[M] || 1;
        const secForFrac = (frac) => {
          const target = Math.max(0, Math.min(1, frac)) * totAct;
          let lo = 0;
          let hi = M;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cdf[mid] < target) lo = mid + 1;
            else hi = mid;
          }
          return (f0 + lo) / fps;
        };

        // Ponderar cada palabra por su número real de sílabas fonéticas (en vez de longitud en caracteres)
        const segLang = (this.karaokeService && typeof this.karaokeService._detectPhraseLanguage === 'function')
          ? this.karaokeService._detectPhraseLanguage(toks.join(' '), 'auto')
          : 'auto';
        const weights = toks.map((tk, idx) => {
          const syls = (this.karaokeService && typeof this.karaokeService._splitWordIntoNaturalPhoneticSyllables === 'function')
            ? this.karaokeService._splitWordIntoNaturalPhoneticSyllables(tk, segLang)
            : [tk];
          const cleanLen = tk.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length;
          let w = Math.max(1.0, syls.length * 1.35 + Math.min(2.2, cleanLen * 0.14));
          if (/[,.;:?!…]/.test(tk)) w += 0.55;
          if (idx === toks.length - 1) w += 0.55;
          return w;
        });
        const totW = weights.reduce((a, b) => a + b, 0) || toks.length;

        let cumW = 0;
        let wordPrevEnd = trimStartSec;
        for (let ti = 0; ti < toks.length; ti++) {
          let sSec = ti === 0 ? trimStartSec : Math.max(wordPrevEnd, secForFrac(cumW / totW));
          if (ti > 0 && (hasForm || vFlux)) {
            const cF = Math.round(sSec * fps);
            const loF = Math.max(Math.ceil(wordPrevEnd * fps), cF - 9);
            const hiF = Math.min(f1 - 4, cF + 9);
            let bestF = cF;
            let bestSc = -1e9;
            for (let f = loF; f <= hiF; f++) {
              if (vDb[f] >= trimTh - 0.8) {
                const fl = hasForm ? ((vForm[f] || 0) * 0.68 + Math.min(6.0, vFlux ? (vFlux[f] || 0) : 0) * 0.32) : (vFlux[f] || 0);
                const preDrop = Math.max(0, vDb[f] - vDb[Math.max(0, f - 3)]) * 0.18;
                const sc = fl * 1.45 + preDrop - Math.abs(f - cF) * 0.11;
                if (sc > bestSc) { bestSc = sc; bestF = f; }
              }
            }
            sSec = Math.max(wordPrevEnd, bestF / fps);
          }
          cumW += weights[ti];
          const rawE = (ti === toks.length - 1) ? trimEndSec : secForFrac(cumW / totW);
          const eSec = Math.max(sSec + 0.085, Math.min(trimEndSec, rawE));
          outWords.push({
            text: toks[ti],
            startSec: +sSec.toFixed(3),
            endSec: +eSec.toFixed(3),
            isWinStartEdge: Boolean(isWinEdgeChunk && !trimmedEdgeGap && ti === 0),
            isSegStart: (ti === 0),
            isSegEnd: (ti === toks.length - 1),
            fromSegmentMode: true
          });
          wordPrevEnd = eSec;
        }
        prevEndSec = wordPrevEnd;
      }

      return outWords;
    }

    _findStressedSyllableIndex(pieces, cleanWord = '') {
      if (!Array.isArray(pieces) || pieces.length <= 1) return 0;
      const K = pieces.length;
      for (let i = 0; i < K; i++) {
        if (/[áéíóúÁÉÍÓÚ]/.test(pieces[i])) return i;
      }
      const core = String(cleanWord || pieces.join('')).replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ]+$/g, '');
      if (!core) return K - 1;
      return /[aeiouáéíóúüns]$/i.test(core) ? Math.max(0, K - 2) : (K - 1);
    }

    _sampleVadAtFrame(vocalProfile, f, fHz = 100) {
      if (!vocalProfile) return -1;
      const vad = vocalProfile.vadCurve;
      if (vad && vad.length > 0) {
        const vadHz = vocalProfile.vadHz || 20;
        const pos = (f / Math.max(1, fHz)) * vadHz;
        const i0 = Math.max(0, Math.min(vad.length - 1, Math.floor(pos)));
        const i1 = Math.min(vad.length - 1, i0 + 1);
        const frac = pos - i0;
        return vad[i0] * (1 - frac) + vad[i1] * frac;
      }
      if (vocalProfile.vocalProb && f >= 0 && f < vocalProfile.vocalProb.length) {
        return vocalProfile.vocalProb[f];
      }
      return -1;
    }

    _sampleVadOffsetAtFrame(vocalProfile, f, fHz = 100) {
      if (!vocalProfile || !vocalProfile.vadOffset || vocalProfile.vadOffset.length === 0) return 0;
      const vOff = vocalProfile.vadOffset;
      const vadHz = vocalProfile.vadHz || 20;
      const pos = (f / Math.max(1, fHz)) * vadHz;
      const i0 = Math.max(0, Math.min(vOff.length - 1, Math.floor(pos)));
      const i1 = Math.min(vOff.length - 1, i0 + 1);
      const frac = pos - i0;
      return vOff[i0] * (1 - frac) + vOff[i1] * frac;
    }

    _extendVoicedTailSec(vocalProfile, startSec, seedEndSec, hardMaxEndSec, naturalMaxDur = 2.6) {
      const baseEnd = Math.max(startSec + 0.30, Math.min(hardMaxEndSec, seedEndSec));
      if (!vocalProfile || !vocalProfile.vocEnergyDb || hardMaxEndSec <= baseEnd + 0.04) {
        return baseEnd;
      }
      const fHz = vocalProfile.frameHz || 100;
      const vDb = vocalProfile.vocEnergyDb;
      const vCent = vocalProfile.centerRatioFrames;
      const vHarm = vocalProfile.vocalHarmonicDb;
      const vProb = vocalProfile.vocalProb;
      const hasVadSignal = Boolean((vProb && vProb.length >= vDb.length) || (vocalProfile.vadCurve && vocalProfile.vadCurve.length > 0));
      const nF = vDb.length;
      const th = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
      const thH = Number.isFinite(vocalProfile.thHarmDb) ? vocalProfile.thHarmDb : -30;
      const hasHarm = Boolean(vHarm && vHarm.length >= nF);

      const fStart = Math.max(0, Math.min(nF - 1, Math.floor(startSec * fHz)));
      const fSeed = Math.max(fStart, Math.min(nF - 1, Math.round(baseEnd * fHz)));
      const maxCapSec = Math.min(hardMaxEndSec, startSec + Math.max(naturalMaxDur * 1.6, 6.2));
      const fHardMax = Math.max(fSeed, Math.min(nF - 1, Math.ceil(maxCapSec * fHz)));
      const fNaturalLim = Math.min(fHardMax, fStart + Math.round(Math.max(0.75, naturalMaxDur) * fHz));

      const refDbVals = [];
      const refCentVals = [];
      const refVadVals = [];
      const refHarmVals = [];
      for (let f = fStart; f <= Math.max(fStart + 8, fSeed); f++) {
        if (f < nF) {
          refDbVals.push(vDb[f]);
          if (vCent) refCentVals.push(vCent[f]);
          if (hasHarm && vHarm[f] > -55) refHarmVals.push(vHarm[f]);
          if (hasVadSignal) refVadVals.push(this._sampleVadAtFrame(vocalProfile, f, fHz));
        }
      }
      refDbVals.sort((a, b) => a - b);
      let peakPhraseDb = refDbVals.length > 0 ? refDbVals[Math.floor(refDbVals.length * 0.85)] : th;
      let peakCenterRef = 0.50;
      if (refCentVals.length > 0) {
        refCentVals.sort((a, b) => a - b);
        peakCenterRef = refCentVals[Math.floor(refCentVals.length * 0.80)];
      }
      let peakVadRef = 0.65;
      if (refVadVals.length > 4) {
        refVadVals.sort((a, b) => a - b);
        peakVadRef = Math.max(0.40, refVadVals[Math.floor(refVadVals.length * 0.85)]);
      }
      let peakHarmRef = thH;
      if (refHarmVals.length > 4) {
        refHarmVals.sort((a, b) => a - b);
        peakHarmRef = refHarmVals[Math.floor(refHarmVals.length * 0.85)];
      }

      const isFrameVoiced = (f, deepSustain) => {
        const eDb = vDb[f];
        const strongCenter = Boolean(vCent && peakCenterRef >= 0.60);
        const centMin = strongCenter
          ? Math.max(0.36, peakCenterRef - (deepSustain ? 0.16 : 0.24))
          : (deepSustain ? 0.38 : 0.34);
        if (vCent && vCent[f] < centMin) return false;
        const vadVal = hasVadSignal ? this._sampleVadAtFrame(vocalProfile, f, fHz) : -1;
        const vadCut = Math.max(0.24, Math.min(0.44, peakVadRef * (deepSustain ? 0.46 : 0.42)));

        if (hasVadSignal && vadVal < Math.max(0.18, vadCut * 0.62)) {
          if (eDb < peakPhraseDb - 6.0 || (hasHarm && vHarm[f] < peakHarmRef - 8.5)) return false;
        }
        const normalFloorDb = Math.max(th - 1.8, peakPhraseDb - 13.5);
        const deepFloorDb = Math.max(th - 0.5, peakPhraseDb - 7.5);
        if (hasHarm && deepSustain && vHarm[f] >= Math.max(thH + 1.5, peakHarmRef - 10.5) && eDb >= Math.max(th - 1.5, peakPhraseDb - 11.0)) {
          return !hasVadSignal || vadVal >= vadCut * 0.60;
        }
        return eDb >= (deepSustain ? deepFloorDb : normalFloorDb) && (!hasVadSignal || vadVal >= vadCut);
      };

      const seedWinLo = Math.max(fStart, fSeed - Math.round(0.10 * fHz));
      const seedWinHi = Math.min(fHardMax, fSeed + Math.round(0.10 * fHz));
      let voicedNearSeed = 0;
      for (let f = seedWinLo; f <= seedWinHi; f++) {
        if (isFrameVoiced(f, false)) voicedNearSeed++;
      }
      if (voicedNearSeed < 3 && (baseEnd - startSec) >= 0.55) return baseEnd;

      const silenceHoldFrames = Math.max(10, Math.round(0.24 * fHz));
      let lastVoiced = fSeed;
      for (let f = fSeed; f <= fHardMax; f++) {
        const deepSustain = f > fNaturalLim;
        if (isFrameVoiced(f, deepSustain)) {
          if (vDb[f] > peakPhraseDb) peakPhraseDb = vDb[f];
          if (hasHarm && vHarm[f] > peakHarmRef) peakHarmRef = vHarm[f];
          lastVoiced = f;
        } else {
          let silentRun = 0;
          const checkLim = Math.min(fHardMax, f + silenceHoldFrames);
          for (let s = f; s <= checkLim; s++) {
            if (!isFrameVoiced(s, s > fNaturalLim)) silentRun++;
          }
          if (silentRun >= Math.min(silenceHoldFrames, checkLim - f + 1)) break;
        }
      }

      return Math.max(baseEnd, Math.min(hardMaxEndSec, +((lastVoiced + 2) / fHz).toFixed(3)));
    }

    _findPhraseVocalEndSec(vocalProfile, startSec, hintEndSec, hardMaxEndSec, naturalMaxDur = 3.2, estSylCount = 6) {
      const safeHint = Math.max(startSec + 0.40, Math.min(hardMaxEndSec, hintEndSec));
      if (!vocalProfile || !vocalProfile.vocEnergyDb || hardMaxEndSec <= startSec + 0.45) {
        return safeHint;
      }
      const fHz = vocalProfile.frameHz || 100;
      const vDb = vocalProfile.vocEnergyDb;
      const vCent = vocalProfile.centerRatioFrames;
      const vHarm = vocalProfile.vocalHarmonicDb;
      const hasVadOffset = Boolean(vocalProfile.vadOffset && vocalProfile.vadOffset.length > 0);
      const hasVadSignal = Boolean((vocalProfile.vadCurve && vocalProfile.vadCurve.length > 0) || (vocalProfile.vocalProb && vocalProfile.vocalProb.length >= vDb.length));
      const nF = vDb.length;
      const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
      const thHarm = Number.isFinite(vocalProfile.thHarmDb) ? vocalProfile.thHarmDb : -30;
      const hasHarm = Boolean(vHarm && vHarm.length >= nF);

      const fStart = Math.max(0, Math.min(nF - 1, Math.floor(startSec * fHz)));
      const fHardMax = Math.max(fStart, Math.min(nF - 1, Math.ceil(hardMaxEndSec * fHz)));
      const sylCapSec = startSec + Math.max(3.1, estSylCount * 0.72 + 1.65);
      const scanCeilingSec = Math.min(hardMaxEndSec, sylCapSec);
      const fScanEnd = Math.max(fStart + Math.round(0.45 * fHz), Math.min(fHardMax, Math.round(scanCeilingSec * fHz)));

      const dbVals = [];
      const harmVals = [];
      const centVals = [];
      const vadVals = [];
      const refEndF = Math.min(fScanEnd, fStart + Math.round(Math.max(2.2, estSylCount * 0.42 + 0.8) * fHz));
      for (let f = fStart; f <= refEndF; f += 2) {
        dbVals.push(vDb[f]);
        if (hasHarm && vHarm[f] > -55) harmVals.push(vHarm[f]);
        if (vCent) centVals.push(vCent[f]);
        if (hasVadSignal) vadVals.push(this._sampleVadAtFrame(vocalProfile, f, fHz));
      }
      dbVals.sort((a, b) => a - b);
      const peakDb = dbVals.length > 0 ? dbVals[Math.floor(dbVals.length * 0.88)] : thVoc;
      let peakHarm = thHarm;
      if (harmVals.length > 4) {
        harmVals.sort((a, b) => a - b);
        peakHarm = harmVals[Math.floor(harmVals.length * 0.88)];
      }
      let peakCent = 0.52;
      if (centVals.length > 4) {
        centVals.sort((a, b) => a - b);
        peakCent = centVals[Math.floor(centVals.length * 0.82)];
      }
      let peakVad = 0.62;
      if (vadVals.length > 4) {
        vadVals.sort((a, b) => a - b);
        peakVad = Math.max(0.30, vadVals[Math.floor(vadVals.length * 0.88)]);
      }

      const centMin = peakCent >= 0.60 ? Math.max(0.36, peakCent - 0.25) : 0.34;
      const vadActiveThr = Math.max(0.28, Math.min(0.48, peakVad * 0.56));
      const vadDeepDeadThr = Math.max(0.20, peakVad * 0.38);

      const isActiveVocalFrame = (f) => {
        const eDb = vDb[f];
        if (eDb < Math.max(thVoc - 2.5, peakDb - 13.5)) return false;
        if (vCent && vCent[f] < centMin) return false;
        if (hasVadSignal) {
          const vv = this._sampleVadAtFrame(vocalProfile, f, fHz);
          if (vv >= vadActiveThr) {
            return eDb >= Math.max(thVoc - 2.0, peakDb - 10.5) || (hasHarm && vHarm[f] >= Math.max(thHarm - 1.0, peakHarm - 10.5));
          }
          if (vv >= vadActiveThr * 0.72 && eDb >= Math.max(thVoc - 0.5, peakDb - 6.8)) {
            if (hasHarm && vHarm[f] >= Math.max(thHarm + 1.0, peakHarm - 7.5)) return true;
          }
          return false;
        }
        if (hasHarm) {
          return eDb >= Math.max(thVoc - 1.5, peakDb - 10.0) && vHarm[f] >= Math.max(thHarm - 1.0, peakHarm - 10.5);
        }
        return eDb >= Math.max(thVoc - 1.2, peakDb - 9.5);
      };

      const isDeepSilenceFrame = (f) => {
        const eDb = vDb[f];
        if (eDb < Math.max(thVoc - 1.5, peakDb - 11.5)) return true;
        if (hasVadSignal) {
          const vv = this._sampleVadAtFrame(vocalProfile, f, fHz);
          if (vv < vadDeepDeadThr && eDb < peakDb - 4.5) return true;
          if (vv < vadActiveThr * 0.85 && eDb < peakDb - 7.5) return true;
        }
        return false;
      };

      const minPhraseDurSec = Math.min(scanCeilingSec - startSec, Math.max(0.75, Math.min(4.2, estSylCount * 0.18)));
      const minPhraseF = Math.min(fScanEnd, fStart + Math.round(minPhraseDurSec * fHz));
      const longSoloGapF = Math.round(0.95 * fHz);
      let deadRun = 0;
      let upperBoundF = fScanEnd;
      for (let f = fStart; f <= fScanEnd; f++) {
        if (isDeepSilenceFrame(f)) {
          deadRun++;
          if (f >= minPhraseF && deadRun >= longSoloGapF) {
            upperBoundF = Math.max(minPhraseF, f - deadRun + Math.round(0.15 * fHz));
            break;
          }
        } else {
          deadRun = 0;
        }
      }

      const backMarginF = (hardMaxEndSec - scanCeilingSec < 0.25) ? Math.round(0.18 * fHz) : Math.round(0.06 * fHz);
      let fBackStart = Math.max(minPhraseF, upperBoundF - backMarginF);
      const valleyWinHalf = Math.round(0.18 * fHz);
      const valleySearchLo = Math.max(
        minPhraseF,
        fStart + Math.round(Math.max(0.85, Math.min(estSylCount * 0.22, (fBackStart - fStart) * 0.55 / fHz)) * fHz)
      );
      if (fBackStart - valleySearchLo >= Math.round(0.55 * fHz)) {
        let minValleyScore = 1e9;
        let minValleyF = -1;
        for (let f = fBackStart - valleyWinHalf; f >= valleySearchLo + valleyWinHalf; f -= 5) {
          let sumVad = 0;
          let sumDb = 0;
          let cnt = 0;
          for (let k = f - valleyWinHalf; k <= f + valleyWinHalf; k += 4) {
            sumDb += vDb[k];
            if (hasVadSignal) sumVad += this._sampleVadAtFrame(vocalProfile, k, fHz);
            cnt++;
          }
          const mDb = sumDb / Math.max(1, cnt);
          const mVad = hasVadSignal ? (sumVad / Math.max(1, cnt)) : Math.max(0, Math.min(1, (mDb - (thVoc - 6)) / 16));
          const eNorm = Math.max(0, Math.min(1, (mDb - (peakDb - 14.0)) / 14.0));
          const vScore = mVad * 0.65 + eNorm * 0.35;
          if (vScore < minValleyScore) {
            minValleyScore = vScore;
            minValleyF = f;
          }
        }
        if (minValleyF > 0 && minValleyScore < Math.min(0.28, peakVad * 0.42)) {
          let postStrongFrames = 0;
          const postCheckLo = Math.min(fBackStart, minValleyF + Math.round(0.10 * fHz));
          const postCheckHi = Math.max(postCheckLo, upperBoundF - Math.round(0.08 * fHz));
          for (let k = postCheckLo; k <= postCheckHi; k += 2) {
            if (isActiveVocalFrame(k) && vDb[k] >= peakDb - 7.5) postStrongFrames += 2;
          }
          if (postStrongFrames < Math.round(0.22 * fHz)) fBackStart = minValleyF;
        }
      }

      const minTailClusterF = Math.round(0.11 * fHz);
      let activeRun = 0;
      let foundEndF = -1;
      for (let f = fBackStart; f >= fStart + Math.round(0.42 * fHz); f--) {
        if (isActiveVocalFrame(f)) {
          activeRun++;
          if (activeRun >= minTailClusterF) {
            foundEndF = f + activeRun - 1;
            break;
          }
        } else {
          activeRun = 0;
        }
      }
      if (foundEndF < 0) {
        foundEndF = Math.max(fStart + Math.round(0.42 * fHz), Math.min(fBackStart, Math.round(safeHint * fHz)));
      }

      if (hasVadOffset && foundEndF > minPhraseF + Math.round(0.25 * fHz)) {
        const searchBackLo = Math.max(minPhraseF, foundEndF - Math.round(1.8 * fHz));
        let bestDropF = -1;
        let bestDropScore = 0;
        for (let f = foundEndF; f >= searchBackLo; f -= 2) {
          const vOff = this._sampleVadOffsetAtFrame(vocalProfile, f, fHz);
          if (vOff < 0.24) continue;
          const p0 = Math.min(fBackStart, f + Math.round(0.15 * fHz));
          if (fBackStart - p0 < Math.round(0.25 * fHz)) continue;
          let postMaxVad = 0;
          let postSumDb = 0;
          let postCnt = 0;
          for (let k = p0; k <= fBackStart; k += 4) {
            const vv = this._sampleVadAtFrame(vocalProfile, k, fHz);
            if (vv > postMaxVad) postMaxVad = vv;
            postSumDb += vDb[k];
            postCnt++;
          }
          const postMeanDb = postCnt > 0 ? (postSumDb / postCnt) : -60;
          if (postMaxVad < Math.max(0.44, peakVad * 0.74) && postMeanDb < peakDb - 4.2) {
            const sc = vOff + (peakDb - postMeanDb) * 0.03;
            if (sc > bestDropScore) {
              bestDropScore = sc;
              bestDropF = f;
            }
          }
        }
        if (bestDropF > 0 && bestDropF < foundEndF) foundEndF = bestDropF;
      }

      return Math.max(startSec + 0.40, Math.min(hardMaxEndSec, +((foundEndF + 2) / fHz).toFixed(3)));
    }

    /**
     * Subdivide cada palabra en sílabas fonéticas naturales y ancla cada sílaba
     * dentro de [wordStartSec, wordEndSec] con resolución de 10 ms (100 Hz) mediante
     * flujo formántico Mid/Side + protección de mesetas vocálicas sostenidas (Viterbi 1D).
     */
    _splitWordAndAlignSyllables100Hz(wordText, wordStartSec, wordEndSec, vocalProfile, langHint = '') {
      const cleanWord = repairSpanishBrokenAccents(String(wordText || '').trim());
      if (!cleanWord) return [];

      const spanSec = Math.max(0.12, wordEndSec - wordStartSec);
      const rawPieces = (this.karaokeService && typeof this.karaokeService._splitWordIntoNaturalPhoneticSyllables === 'function')
        ? this.karaokeService._splitWordIntoNaturalPhoneticSyllables(cleanWord, langHint)
        : [cleanWord];
      const pieces = Array.isArray(rawPieces) && rawPieces.length > 0 ? rawPieces : [cleanWord];
      const K = pieces.length;

      if (K === 1 || !vocalProfile || !vocalProfile.vowelFlux) {
        const subDur = spanSec / K;
        return pieces.map((p, idx) => {
          const s = wordStartSec + idx * subDur;
          const e = (idx === K - 1) ? wordEndSec : Math.max(s + 0.065, wordStartSec + (idx + 1) * subDur - 0.01);
          return {
            text: p,
            displayText: idx === K - 1 ? `${p} ` : p,
            startSec: +s.toFixed(3),
            endSec: +Math.max(s + 0.065, e).toFixed(3)
          };
        });
      }

      const fHz = vocalProfile.frameHz || 100;
      const vDb = vocalProfile.vocEnergyDb;
      const vFlux = vocalProfile.vowelFlux;
      const vFormFlux = vocalProfile.vocalFormantFlux;
      const vHarm = vocalProfile.vocalHarmonicDb;
      const hasFormant = Boolean(vFormFlux && vFormFlux.length >= vFlux.length);
      const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
      const f0 = Math.max(0, Math.floor(wordStartSec * fHz));
      const f1 = Math.min(vFlux.length - 1, Math.ceil(wordEndSec * fHz));
      const M = f1 - f0 + 1;
      const minStep = Math.max(3, Math.min(8, Math.floor(M / (K + 0.3))));
      const stressIdx = this._findStressedSyllableIndex(pieces, cleanWord);
      const isLongSustainedWord = spanSec >= 0.60 && K >= 2;

      const weights = pieces.map((p, idx) => {
        let w = 1.0;
        if (/[áéíóúÁÉÍÓÚ]/.test(p)) w += 0.36;
        if (/[aeoAEO]/.test(p)) w += 0.14;
        if (idx === stressIdx) {
          w += isLongSustainedWord ? (0.95 + Math.min(3.2, (spanSec - 0.55) * 1.45)) : 0.24;
        }
        if (idx === K - 1) {
          w += isLongSustainedWord && idx !== stressIdx ? 0.16 : 0.22;
        }
        return w;
      });
      const totalW = weights.reduce((a, b) => a + b, 0) || K;

      if (M >= K * minStep) {
        if (isLongSustainedWord) {
          const onsetCdf = new Float32Array(M + 1);
          const isPlateau = new Uint8Array(M);
          const prefPlateau = new Int32Array(M + 1);
          const nAll = vDb.length;

          for (let m = 0; m < M; m++) {
            const fAbs = f0 + m;
            const eDb = vDb[fAbs];
            const rawFlux = vFlux[fAbs] || 0;
            const formFlux = hasFormant ? (vFormFlux[fAbs] || 0) : rawFlux;
            const effFlux = hasFormant ? (formFlux * 0.72 + Math.min(6.0, rawFlux) * 0.28) : rawFlux;
            const voiced = eDb >= (thVoc - 2.4);
            let plateau = 0;
            if (hasFormant) {
              const hStable = !vHarm || (Math.abs(vHarm[fAbs] - vHarm[Math.max(0, fAbs - 5)]) < 3.4 && Math.abs(vHarm[fAbs] - vHarm[Math.min(nAll - 1, fAbs + 5)]) < 3.4);
              plateau = (voiced && formFlux < 1.25 && hStable) ? 1 : 0;
            } else {
              const ePrev = vDb[Math.max(0, fAbs - 4)];
              const eNext = vDb[Math.min(nAll - 1, fAbs + 4)];
              plateau = (voiced && rawFlux < 0.85 && Math.abs(eDb - ePrev) < 2.0 && Math.abs(eDb - eNext) < 2.0) ? 1 : 0;
            }
            isPlateau[m] = plateau;
            prefPlateau[m + 1] = prefPlateau[m] + plateau;
            onsetCdf[m + 1] = onsetCdf[m] + (plateau ? 0.04 : (voiced ? (0.14 + Math.min(8.0, effFlux) * 1.2) : 0.04));
          }

          const totAct = onsetCdf[M] || 1;
          const cdfFrame = (frac) => {
            const target = Math.max(0, Math.min(1, frac)) * totAct;
            let lo = 0;
            let hi = M - 1;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (onsetCdf[mid + 1] < target) lo = mid + 1;
              else hi = mid;
            }
            return f0 + lo;
          };

          const cdfBlend = Math.max(0.45, Math.min(0.84, (spanSec - 0.50) * 0.55));
          const idealFrames = new Array(K);
          let cumW = 0;
          for (let k = 0; k < K; k++) {
            const ratio = cumW / totalW;
            const unifF = f0 + Math.round(ratio * Math.max(1, M - minStep));
            const cF = cdfFrame(ratio);
            idealFrames[k] = k === 0 ? f0 : Math.round((1 - cdfBlend) * unifF + cdfBlend * cF);
            cumW += weights[k];
          }
          for (let k = 1; k < K; k++) {
            if (idealFrames[k] < idealFrames[k - 1] + minStep) idealFrames[k] = idealFrames[k - 1] + minStep;
          }

          const stride = M > 260 ? 2 : 1;
          const Ms = Math.ceil(M / stride);
          const minStepS = Math.max(1, Math.floor(minStep / stride));
          const dp = new Float32Array(K * Ms).fill(-1e9);
          const back = new Int32Array(K * Ms).fill(-1);
          dp[0] = 0;

          for (let k = 1; k < K; k++) {
            const expGapS = Math.max(minStepS, (idealFrames[k] - idealFrames[k - 1]) / stride);
            const isPrevSustainCand = (k - 1 === stressIdx || k - 1 === K - 1);
            const devScale = Math.max(8, M * 0.34);

            for (let ms = k * minStepS; ms < Ms - (K - 1 - k) * minStepS; ms++) {
              const m = Math.min(M - 1, ms * stride);
              const fAbs = f0 + m;
              const dev = Math.abs(fAbs - idealFrames[k]) / devScale;
              const plateauPen = isPlateau[m] ? 2.45 : 0;
              const emitFlux = hasFormant ? ((vFormFlux[fAbs] || 0) * 0.72 + Math.min(6.0, vFlux[fAbs] || 0) * 0.28) : (vFlux[fAbs] || 0);
              const emit = emitFlux * 1.65 + (vDb[fAbs] - thVoc) * 0.12 - dev * dev * 1.15 - plateauPen;

              const pMin = (k - 1) * minStepS;
              const pMax = ms - minStepS;
              let bestVal = -1e9;
              let bestP = -1;
              for (let pms = pMin; pms <= pMax; pms++) {
                const pv = dp[(k - 1) * Ms + pms];
                if (pv <= -1e8) continue;
                const gapS = ms - pms;
                const gapSec = (gapS * stride) / fHz;
                let transPen = 0;
                if (!isPrevSustainCand && gapSec > 0.42) {
                  const over = (gapSec - 0.38) / 0.25;
                  transPen = over * over * 1.45;
                } else {
                  const gd = (gapS - expGapS) / Math.max(3, expGapS * 0.72);
                  transPen = gd * gd * 0.90;
                }
                if (gapS > expGapS * 1.1) {
                  const pm = Math.min(M - 1, pms * stride);
                  const inner = Math.max(1, (m - 2) - (pm + 2));
                  const pFrac = (m - 2 > pm + 2) ? ((prefPlateau[m - 2] - prefPlateau[pm + 2]) / inner) : 0;
                  if (pFrac >= 0.45) transPen *= Math.max(0.14, 1.0 - pFrac * 0.88);
                }
                const cand = pv - transPen;
                if (cand > bestVal) {
                  bestVal = cand;
                  bestP = pms;
                }
              }
              if (bestP !== -1) {
                dp[k * Ms + ms] = bestVal + emit;
                back[k * Ms + ms] = bestP;
              }
            }
          }

          const lastIsStressed = (K - 1 === stressIdx);
          let bestEndMs = -1;
          let bestEndVal = -1e9;
          for (let ms = (K - 1) * minStepS; ms < Ms; ms++) {
            const baseV = dp[(K - 1) * Ms + ms];
            if (baseV <= -1e8) continue;
            const mStart = Math.min(M - 1, ms * stride);
            const tailSec = ((M - 1) - mStart) / fHz;
            let tailPen = 0;
            if (!lastIsStressed && tailSec > 0.52) {
              const inner = Math.max(1, (M - 2) - (mStart + 2));
              const pFrac = (M - 2 > mStart + 2) ? ((prefPlateau[M - 2] - prefPlateau[mStart + 2]) / inner) : 0;
              if (pFrac < 0.42) {
                const over = (tailSec - 0.44) / 0.30;
                tailPen = Math.min(4.5, over * over * 0.85);
              }
            }
            const score = baseV - tailPen;
            if (score > bestEndVal) {
              bestEndVal = score;
              bestEndMs = ms;
            }
          }

          if (bestEndMs !== -1 && bestEndVal > -1e7) {
            const chosenFrames = new Array(K);
            let curMs = bestEndMs;
            for (let k = K - 1; k >= 0; k--) {
              chosenFrames[k] = f0 + Math.min(M - 1, curMs * stride);
              curMs = back[k * Ms + curMs];
            }
            chosenFrames[0] = f0;
            if (stride > 1) {
              for (let k = 1; k < K; k++) {
                const loF = Math.max(chosenFrames[k - 1] + minStep, chosenFrames[k] - 3);
                const hiF = Math.min((k + 1 < K ? chosenFrames[k + 1] - minStep : f1 - minStep), chosenFrames[k] + 3);
                let bF = chosenFrames[k];
                let bSc = -1e9;
                for (let f = loF; f <= hiF; f++) {
                  const fl = hasFormant ? ((vFormFlux[f] || 0) * 0.72 + Math.min(6.0, vFlux[f] || 0) * 0.28) : (vFlux[f] || 0);
                  const sc = fl * 1.5 - (isPlateau[f - f0] ? 2.0 : 0);
                  if (sc > bSc) { bSc = sc; bF = f; }
                }
                chosenFrames[k] = bF;
              }
            }
            const outSyls = [];
            for (let k = 0; k < K; k++) {
              const sSec = k === 0 ? wordStartSec : (chosenFrames[k] / fHz);
              const nextSec = (k + 1 < K) ? (chosenFrames[k + 1] / fHz) : wordEndSec;
              const eSec = Math.max(sSec + 0.065, Math.min(wordEndSec, nextSec - 0.008));
              outSyls.push({
                text: pieces[k],
                displayText: k === K - 1 ? `${pieces[k]} ` : pieces[k],
                startSec: +sSec.toFixed(3),
                endSec: +eSec.toFixed(3)
              });
            }
            return outSyls;
          }
        }

        const idealFrames = [];
        let cumW = 0;
        for (let k = 0; k < K; k++) {
          idealFrames.push(f0 + Math.round((cumW / totalW) * Math.max(1, M - minStep)));
          cumW += weights[k];
        }

        const chosenFrames = new Array(K);
        chosenFrames[0] = f0;
        for (let k = 1; k < K; k++) {
          const prevF = chosenFrames[k - 1];
          const minF = prevF + minStep;
          const maxF = f1 - (K - k) * minStep;
          const targetF = idealFrames[k];
          let bestF = Math.max(minF, Math.min(maxF, targetF));
          let bestScore = -1e9;
          const searchR = Math.max(4, Math.round(0.09 * fHz));
          const sLo = Math.max(minF, targetF - searchR);
          const sHi = Math.min(maxF, targetF + searchR);
          for (let f = sLo; f <= sHi; f++) {
            const dev = (f - targetF) / Math.max(3, searchR);
            const fl = hasFormant ? ((vFormFlux[f] || 0) * 0.70 + Math.min(6.0, vFlux[f] || 0) * 0.30) : (vFlux[f] || 0);
            const score = fl * 1.6 + (vDb[f] - thVoc) * 0.15 - dev * dev * 2.1;
            if (score > bestScore) {
              bestScore = score;
              bestF = f;
            }
          }
          chosenFrames[k] = bestF;
        }

        const outSyls = [];
        for (let k = 0; k < K; k++) {
          const sSec = k === 0 ? wordStartSec : (chosenFrames[k] / fHz);
          const nextSec = (k + 1 < K) ? (chosenFrames[k + 1] / fHz) : wordEndSec;
          const eSec = Math.max(sSec + 0.065, Math.min(wordEndSec, nextSec - 0.008));
          outSyls.push({
            text: pieces[k],
            displayText: k === K - 1 ? `${pieces[k]} ` : pieces[k],
            startSec: +sSec.toFixed(3),
            endSec: +eSec.toFixed(3)
          });
        }
        return outSyls;
      }

      const outSyls = [];
      let cursor = wordStartSec;
      for (let k = 0; k < K; k++) {
        const dSec = spanSec * (weights[k] / totalW);
        const sSec = cursor;
        const eSec = (k === K - 1) ? wordEndSec : Math.max(sSec + 0.065, sSec + dSec - 0.008);
        outSyls.push({
          text: pieces[k],
          displayText: k === K - 1 ? `${pieces[k]} ` : pieces[k],
          startSec: +sSec.toFixed(3),
          endSec: +eSec.toFixed(3)
        });
        cursor += dSec;
      }
      return outSyls;
    }

    _refineWhisperWordsWithReferenceLexicon(whisperWords, refLines) {
      if (!Array.isArray(whisperWords) || whisperWords.length === 0) return [];
      if (!Array.isArray(refLines) || refLines.length === 0) return whisperWords;

      const norm = (s) => String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ]/g, '');

      const refVocab = [];
      for (const l of refLines) {
        const ws = String(l?.text || '').split(/\s+/).filter(Boolean);
        for (const w of ws) {
          const n = norm(w);
          if (n.length >= 3) refVocab.push({ raw: w.replace(/^[¡!¿?,"']+|[¡!¿?,"']+$/g, ''), norm: n });
        }
      }
      if (refVocab.length === 0) return whisperWords;

      return whisperWords.map((wObj) => {
        const wn = norm(wObj.text);
        if (wn.length < 3) return wObj;
        let bestMatch = null;
        let bestSim = 0.74;
        for (const rv of refVocab) {
          if (rv.norm === wn) { bestMatch = rv.raw; break; }
          if (Math.abs(rv.norm.length - wn.length) > 2 || rv.norm[0] !== wn[0]) continue;
          let shared = 0;
          for (let i = 0; i < wn.length - 1; i++) {
            if (rv.norm.includes(wn.slice(i, i + 2))) shared++;
          }
          const sim = (2 * shared) / Math.max(2, (wn.length - 1) + (rv.norm.length - 1));
          if (sim > bestSim) {
            bestSim = sim;
            bestMatch = rv.raw;
          }
        }
        return bestMatch ? { ...wObj, text: bestMatch } : wObj;
      });
    }

    /**
     * ALINEADOR FORZADO PALABRA A PALABRA Y SÍLABA A SÍLABA SOBRE VOZ REAL TRANSCRITA:
     * 1) Votación Hough multi-clúster + Cadena Monotónica DP (desambigua estribillos, captura intros y cortes ±35s).
     * 2) LCS monotónica rolling-row hasta 1250 palabras sobre el corredor de voz transcrita.
     * 3) Micro-anclaje 100 Hz (10 ms) con `vocalFormantFlux` Mid/Side en cada palabra coincidente,
     *    distribución CDF de formantes vocales para palabras interiores sin match directo y Viterbi silábico 10 ms.
     */
    _alignReferenceLyricsToWhisperRealAudio(key, refLines, whisperWords, vocalProfile, actualDurSec = 195, opts = {}) {
      const emptyResult = {
        lines: null,
        shiftSec: 0,
        slope: 1.0,
        anchoredLines: 0,
        matchedWords: 0,
        matchedContentWords: 0,
        hasGlobalLock: false,
        isPiecewise: false,
        spreadSec: 0,
        bucketSpreadSec: 0,
        maxLinearResidSec: 0,
        bucketSpanSec: 0,
        bucketCount: 0
      };
      if (!Array.isArray(refLines) || refLines.length === 0) return emptyResult;
      if (!Array.isArray(whisperWords) || whisperWords.length < 3) return emptyResult;

      const norm = (s) => String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');

      const phonNorm = (n) => {
        if (!n) return '';
        return n
          .replace(/h/g, '')
          .replace(/v/g, 'b')
          .replace(/z/g, 's')
          .replace(/c(?=[ei])/g, 's')
          .replace(/qu/g, 'k')
          .replace(/k/g, 'c')
          .replace(/ll/g, 'y')
          .replace(/([a-z])\1+/g, '$1');
      };

      const STOPWORDS = new Set([
        'a', 'e', 'i', 'o', 'u', 'y', 'de', 'la', 'el', 'en', 'un', 'es', 'no', 'si', 'se',
        'me', 'te', 'lo', 'le', 'al', 'su', 'mi', 'tu', 'que', 'las', 'los', 'del', 'por', 'con',
        'the', 'and', 'you', 'for', 'are', 'but', 'not', 'all', 'can', 'was', 'its', 'my', 'to', 'in', 'of', 'on', 'it', 'is', 'be', 'so', 'we'
      ]);

      const HALLUCINATION_TOKENS = new Set([
        'subtitulos', 'subtitulado', 'amara', 'suscribete', 'suscribanse', 'graciasporver', 'music', 'musica', 'aplausos'
      ]);

      const diceSim = (a, b) => {
        if (!a || !b) return 0;
        if (a === b) return 1.0;
        if (a.length < 2 || b.length < 2) return 0;
        if (Math.abs(a.length - b.length) > Math.max(3, Math.floor(Math.max(a.length, b.length) * 0.45))) return 0;
        let shared = 0;
        const used = new Uint8Array(b.length);
        for (let i = 0; i < a.length - 1; i++) {
          const bg = a.slice(i, i + 2);
          for (let j = 0; j < b.length - 1; j++) {
            if (!used[j] && b.slice(j, j + 2) === bg) {
              used[j] = 1;
              shared++;
              break;
            }
          }
        }
        return (2 * shared) / Math.max(2, (a.length - 1) + (b.length - 1));
      };

      const wordSim = (rTok, wTok) => {
        if (!rTok.norm || !wTok.norm) return 0;
        if (rTok.norm === wTok.norm) return rTok.norm.length >= 3 ? 1.0 : (rTok.norm.length === 2 ? 0.78 : 0.45);
        if (rTok.phon && wTok.phon && rTok.phon === wTok.phon) return rTok.phon.length >= 3 ? 0.94 : 0.72;
        const minL = Math.min(rTok.phon.length, wTok.phon.length);
        if (minL >= 4 && Math.abs(rTok.phon.length - wTok.phon.length) <= 2) {
          if (rTok.phon.startsWith(wTok.phon) || wTok.phon.startsWith(rTok.phon)) return 0.86;
        }
        if (minL >= 3) {
          const d = Math.max(diceSim(rTok.norm, wTok.norm), diceSim(rTok.phon, wTok.phon));
          if (d >= 0.66) return d * 0.92;
        }
        return 0;
      };

      const rawLines = [];
      for (let li = 0; li < refLines.length; li++) {
        const l = refLines[li];
        const txt = repairSpanishBrokenAccents(String(l?.text || '').trim());
        if (!txt) continue;
        const rawStart = Number.isFinite(Number(l._rawLrcTimeSec))
          ? Number(l._rawLrcTimeSec)
          : (Number.isFinite(Number(l._origTimeSec)) ? Number(l._origTimeSec) : Math.max(0, Number(l.timeSec) || 0));
        rawLines.push({
          origRef: l,
          text: txt,
          rawStart,
          rawEnd: Number.isFinite(Number(l._rawLrcEndTimeSec))
            ? Number(l._rawLrcEndTimeSec)
            : (Number.isFinite(Number(l.endTimeSec)) ? Number(l.endTimeSec) : (rawStart + 3.2))
        });
      }
      if (rawLines.length === 0) return emptyResult;

      for (let li = 0; li < rawLines.length; li++) {
        const nextS = (li + 1 < rawLines.length) ? rawLines[li + 1].rawStart : (rawLines[li].rawStart + 4.0);
        const maxEnd = Math.max(rawLines[li].rawStart + 0.45, Math.min(rawLines[li].rawStart + 7.5, nextS - 0.04));
        if (!(rawLines[li].rawEnd > rawLines[li].rawStart + 0.35) || rawLines[li].rawEnd > nextS) {
          rawLines[li].rawEnd = maxEnd;
        }
      }

      const R = [];
      const lineWordSpans = new Array(rawLines.length);
      const wordFreq = new Map();

      for (let li = 0; li < rawLines.length; li++) {
        const rl = rawLines[li];
        const tokens = rl.text.split(/\s+/).filter(Boolean);
        const totalChars = Math.max(1, tokens.reduce((acc, t) => acc + Math.max(1, t.length), 0));
        const spanDur = Math.max(0.45, rl.rawEnd - rl.rawStart);
        let cumChars = 0;
        const startIdx = R.length;
        for (let wi = 0; wi < tokens.length; wi++) {
          const rawWord = tokens[wi];
          const n = norm(rawWord);
          const p = phonNorm(n);
          const wStart = rl.rawStart + (cumChars / totalChars) * spanDur;
          const wEnd = rl.rawStart + ((cumChars + Math.max(1, rawWord.length)) / totalChars) * spanDur;
          cumChars += Math.max(1, rawWord.length);
          if (n) wordFreq.set(n, (wordFreq.get(n) || 0) + 1);
          R.push({
            idx: R.length,
            lineIdx: li,
            wordIdxInLine: wi,
            rawText: rawWord,
            norm: n,
            phon: p,
            rawStartSec: wStart,
            rawEndSec: Math.max(wStart + 0.12, wEnd),
            isStop: !n || n.length < 3 || STOPWORDS.has(n),
            idfWeight: 1.0
          });
        }
        lineWordSpans[li] = { startIdx, count: R.length - startIdx };
      }

      for (const r of R) {
        if (r.isStop) {
          r.idfWeight = 0.25;
        } else {
          const freq = wordFreq.get(r.norm) || 1;
          r.idfWeight = Math.min(2.6, (1.0 + Math.min(1.2, (r.norm.length - 2) * 0.18)) / Math.sqrt(freq));
        }
      }

      const sortedRawW = whisperWords
        .map((w) => {
          const rawText = String(w?.text || '').trim();
          const n = norm(rawText);
          const sSec = Number(w?.startSec);
          const eSec = Number(w?.endSec);
          return {
            rawText,
            norm: n,
            phon: phonNorm(n),
            startSec: Number.isFinite(sSec) ? Math.max(0, sSec) : -1,
            endSec: Number.isFinite(eSec) ? Math.max(sSec + 0.10, eSec) : (sSec + 0.30),
            isWinStartEdge: Boolean(w?.isWinStartEdge),
            fromSegmentMode: Boolean(w?.fromSegmentMode)
          };
        })
        .filter(w => w.startSec >= 0 && w.norm.length >= 1 && !HALLUCINATION_TOKENS.has(w.norm))
        .sort((a, b) => a.startSec - b.startSec);

      const W = [];
      let repRunNorm = '';
      let repRunCount = 0;
      let repRunStart = -10;
      for (const w of sortedRawW) {
        if (w.norm === repRunNorm && (w.startSec - repRunStart) <= 2.5) {
          repRunCount++;
          if (repRunCount >= 5) continue;
        } else {
          repRunNorm = w.norm;
          repRunCount = 1;
          repRunStart = w.startSec;
        }
        W.push(w);
      }

      if (R.length < 2 || W.length < 3) return emptyResult;

      const wBucketIds = new Int32Array(W.length);
      let curClusterId = 0;
      let curClusterStartSec = W[0].startSec;
      for (let j = 0; j < W.length; j++) {
        if (j > 0) {
          const gapPrev = W[j].startSec - W[j - 1].startSec;
          const spanFromStart = W[j].startSec - curClusterStartSec;
          if (gapPrev > 4.0 || spanFromStart >= 17.5) {
            curClusterId++;
            curClusterStartSec = W[j].startSec;
          }
        }
        wBucketIds[j] = curClusterId;
      }

      const refFirstSec = rawLines[0].rawStart;
      const refLastSec = rawLines[rawLines.length - 1].rawEnd;
      const minDeltaAllowed = Math.max(-45.0, -refFirstSec - 3.5);
      const maxDeltaAllowed = Math.min(95.0, Math.max(30.0, actualDurSec - refFirstSec + 8.0));
      const firstVocalHint = (vocalProfile && Number.isFinite(vocalProfile.firstVocalSec)) ? vocalProfile.firstVocalSec : null;

      // Etapa 1: Votación Hough ponderada por clúster (palabras + bigramas 5x + trigramas 9x)
      const allVotes = [];
      const bucketVotesMap = new Map();
      const pushVote = (delta, rSec, wSec, weight, isPhraseHit, bId, rLineIdx, contentRIdx) => {
        if (!Number.isFinite(delta) || delta < minDeltaAllowed || delta > maxDeltaAllowed) return;
        if (refFirstSec + delta < -4.0) return;
        if (actualDurSec >= 35 && refLastSec + delta > actualDurSec + 22.0 && refFirstSec + delta > actualDurSec - 5.0) return;
        const v = { delta, rSec, wSec, weight, isPhraseHit, bId, rLineIdx, contentRIdx };
        allVotes.push(v);
        let arr = bucketVotesMap.get(bId);
        if (!arr) { arr = []; bucketVotesMap.set(bId, arr); }
        arr.push(v);
      };

      const maxRForHough = Math.min(R.length, 1250);
      const maxWForHough = Math.min(W.length, 1250);

      for (let j = 0; j < maxWForHough; j++) {
        const w1 = W[j];
        if (!w1.norm) continue;
        const bId = wBucketIds[j];
        for (let i = 0; i < maxRForHough; i++) {
          const r1 = R[i];
          if (!r1.norm) continue;
          const d1 = w1.startSec - r1.rawStartSec;
          if (d1 < minDeltaAllowed || d1 > maxDeltaAllowed) continue;

          const sim1 = wordSim(r1, w1);
          if (sim1 < 0.62) continue;

          if (!r1.isStop && sim1 >= 0.72) {
            pushVote(d1, r1.rawStartSec, w1.startSec, sim1 * r1.idfWeight, false, bId, r1.lineIdx, r1.idx);
          }

          if (i + 1 < maxRForHough) {
            const r2 = R[i + 1];
            const rGap12 = r2.rawStartSec - r1.rawStartSec;
            for (let step = 1; step <= 2 && j + step < maxWForHough; step++) {
              if (wBucketIds[j + step] !== bId) break;
              const w2 = W[j + step];
              const wGap12 = w2.startSec - w1.startSec;
              if (wGap12 < -0.05 || wGap12 > 4.2) continue;
              if (Math.abs(wGap12 - rGap12) > 2.6) continue;
              const sim2 = wordSim(r2, w2);
              if (sim2 < 0.64) continue;

              const dMid = 0.5 * (d1 + (w2.startSec - r2.rawStartSec));
              const contentBoost = 0.75 + 0.35 * Math.max(r1.idfWeight, r2.idfWeight);
              const bigramW = 5.0 * (0.5 * (sim1 + sim2)) * contentBoost * (step === 1 ? 1.0 : 0.78);
              const cIdx = !r1.isStop ? r1.idx : (!r2.isStop ? r2.idx : -1);
              pushVote(dMid, 0.5 * (r1.rawStartSec + r2.rawStartSec), 0.5 * (w1.startSec + w2.startSec), bigramW, true, bId, r1.lineIdx, cIdx);

              if (i + 2 < maxRForHough) {
                const r3 = R[i + 2];
                for (let step3 = step + 1; step3 <= step + 2 && j + step3 < maxWForHough; step3++) {
                  if (wBucketIds[j + step3] !== bId) break;
                  const w3 = W[j + step3];
                  const wGap23 = w3.startSec - w2.startSec;
                  if (wGap23 < -0.05 || wGap23 > 4.2) continue;
                  const sim3 = wordSim(r3, w3);
                  if (sim3 >= 0.64) {
                    const dTri = (d1 + (w2.startSec - r2.rawStartSec) + (w3.startSec - r3.rawStartSec)) / 3;
                    const cIdx3 = !r2.isStop ? r2.idx : (!r3.isStop ? r3.idx : cIdx);
                    pushVote(dTri, r2.rawStartSec, w2.startSec, 4.5 * ((sim1 + sim2 + sim3) / 3) * contentBoost, true, bId, r2.lineIdx, cIdx3);
                    break;
                  }
                }
              }
              break;
            }
          }
        }
      }

      if (allVotes.length === 0) return emptyResult;

      const findTopKConsensusInVotes = (votes, radiusSec = 1.05, maxPeaks = 4) => {
        if (!Array.isArray(votes) || votes.length === 0) return [];
        const sorted = votes.slice().sort((a, b) => a.delta - b.delta);
        const masked = new Uint8Array(sorted.length);
        const peaks = [];

        for (let k = 0; k < maxPeaks; k++) {
          let left = 0;
          let winWeight = 0;
          let bestAdjScore = -1;
          let bestRawWeight = 0;
          let bestRange = null;

          for (let right = 0; right < sorted.length; right++) {
            if (!masked[right]) winWeight += sorted[right].weight;
            while (left <= right && (masked[left] || sorted[right].delta - sorted[left].delta > radiusSec * 2)) {
              if (!masked[left]) winWeight -= sorted[left].weight;
              left++;
            }
            if (winWeight <= 0 || left > right) continue;
            const centerDelta = 0.5 * (sorted[left].delta + sorted[right].delta);
            const distPrior = 1.0 / (1.0 + Math.abs(centerDelta) / 110.0);
            let vocalBonus = 1.0;
            if (firstVocalHint !== null) {
              const predFirst = refFirstSec + centerDelta;
              if (predFirst >= firstVocalHint - 4.0 && predFirst <= firstVocalHint + 12.0) vocalBonus = 1.08;
            }
            const adj = winWeight * distPrior * vocalBonus;
            if (adj > bestAdjScore) {
              bestAdjScore = adj;
              bestRawWeight = winWeight;
              bestRange = [left, right];
            }
          }

          if (!bestRange || bestRawWeight < 3.8) break;
          const inliers = [];
          for (let idx = bestRange[0]; idx <= bestRange[1]; idx++) {
            if (!masked[idx]) inliers.push(sorted[idx]);
          }
          if (inliers.length === 0) break;

          const totalW = inliers.reduce((s, v) => s + v.weight, 0) || 1;
          let accW = 0;
          let medDelta = inliers[0].delta;
          for (const v of inliers) {
            accW += v.weight;
            if (accW >= totalW * 0.5) { medDelta = v.delta; break; }
          }
          let sumR = 0, sumW = 0, phraseHits = 0;
          const contentSet = new Set();
          const lineSet = new Set();
          for (const v of inliers) {
            sumR += v.rSec * v.weight;
            sumW += v.wSec * v.weight;
            if (v.isPhraseHit) phraseHits++;
            if (v.contentRIdx >= 0) contentSet.add(v.contentRIdx);
            if (v.rLineIdx >= 0) lineSet.add(v.rLineIdx);
          }

          peaks.push({
            delta: medDelta,
            rSec: sumR / totalW,
            wSec: sumW / totalW,
            rawWeight: bestRawWeight,
            adjScore: bestAdjScore,
            count: inliers.length,
            phraseHits,
            uniqueContentWords: contentSet.size,
            uniqueLines: lineSet.size,
            bId: inliers[0].bId
          });

          for (let idx = 0; idx < sorted.length; idx++) {
            if (!masked[idx] && Math.abs(sorted[idx].delta - medDelta) <= 2.3) masked[idx] = 1;
          }
        }
        return peaks;
      };

      // Etapa 2: Cadena Monotónica Multi-Cubeta DP
      const sortedBucketIds = Array.from(bucketVotesMap.keys()).sort((a, b) => a - b);
      const allBucketCandidates = [];
      for (const bId of sortedBucketIds) {
        const topPeaks = findTopKConsensusInVotes(bucketVotesMap.get(bId), 1.05, 4);
        for (const pk of topPeaks) {
          const isValid = (pk.phraseHits >= 1 && pk.rawWeight >= 4.6 && pk.uniqueContentWords >= 2) ||
                          (pk.rawWeight >= 7.5 && pk.uniqueContentWords >= 3);
          if (isValid) allBucketCandidates.push(pk);
        }
      }
      allBucketCandidates.sort((a, b) => (a.wSec - b.wSec) || (b.rawWeight - a.rawWeight));

      let selectedChain = [];
      if (allBucketCandidates.length > 0) {
        const N = allBucketCandidates.length;
        const dpScore = new Float64Array(N);
        const dpParent = new Int32Array(N).fill(-1);
        const nodeBaseScore = (p) => p.rawWeight + Math.min(20, p.phraseHits * 1.4) + Math.min(12, p.uniqueContentWords * 1.2) - Math.abs(p.delta) * 0.04;

        for (let i = 0; i < N; i++) {
          const cur = allBucketCandidates[i];
          let bestS = nodeBaseScore(cur);
          let bestPrev = -1;
          for (let prevIdx = 0; prevIdx < i; prevIdx++) {
            const prev = allBucketCandidates[prevIdx];
            if (prev.bId === cur.bId) continue;
            const dw = cur.wSec - prev.wSec;
            const dr = cur.rSec - prev.rSec;
            if (dw < 6.0 || dr < 4.0) continue;
            const deltaJump = cur.delta - prev.delta;
            if (Math.abs(deltaJump) > 35.0) continue;
            if (deltaJump > 0 && dr < dw * 0.22) continue;
            if (deltaJump < 0 && dw < dr * 0.22) continue;

            const jumpAbs = Math.abs(deltaJump);
            const consistencyBonus = jumpAbs <= 1.2 ? 3.5 : (jumpAbs <= 3.0 ? 1.0 : -0.22 * Math.min(28.0, jumpAbs - 1.2));
            const candScore = dpScore[prevIdx] + nodeBaseScore(cur) + consistencyBonus;
            if (candScore > bestS) { bestS = candScore; bestPrev = prevIdx; }
          }
          dpScore[i] = bestS;
          dpParent[i] = bestPrev;
        }

        let bestEnd = 0;
        for (let i = 1; i < N; i++) {
          if (dpScore[i] > dpScore[bestEnd]) bestEnd = i;
        }
        let curIdx = bestEnd;
        while (curIdx >= 0) {
          selectedChain.push(allBucketCandidates[curIdx]);
          curIdx = dpParent[curIdx];
        }
        selectedChain.reverse();
      }

      if (selectedChain.length === 0) {
        const gPeaks = findTopKConsensusInVotes(allVotes, 1.15, 2);
        const gp = gPeaks[0];
        if (gp && ((gp.phraseHits >= 2 && gp.uniqueContentWords >= 4 && gp.rawWeight >= 7.5) || (gp.uniqueContentWords >= 5 && gp.rawWeight >= 10.0))) {
          selectedChain = [gp];
        }
      }
      if (selectedChain.length === 0) return emptyResult;

      const chainOffsets = selectedChain.map(p => p.delta);
      const bucketSpreadSec = Math.max(...chainOffsets) - Math.min(...chainOffsets);
      const bucketSpanSec = selectedChain.length >= 2
        ? Math.max(0, selectedChain[selectedChain.length - 1].rSec - selectedChain[0].rSec)
        : 0;
      let maxLinearResidSec = bucketSpreadSec;
      let finalSlope = 1.0;
      let finalIntercept = selectedChain[0].delta;
      let hasPiecewiseBreak = false;

      if (selectedChain.length === 1) {
        finalSlope = 1.0;
        finalIntercept = selectedChain[0].delta;
        maxLinearResidSec = 0;
      } else if (bucketSpreadSec <= 0.85) {
        const totalCW = selectedChain.reduce((s, p) => s + p.rawWeight, 0) || 1;
        const sortedC = selectedChain.slice().sort((a, b) => a.delta - b.delta);
        let acc = 0;
        for (const p of sortedC) {
          acc += p.rawWeight;
          if (acc >= totalCW * 0.5) { finalIntercept = p.delta; break; }
        }
        maxLinearResidSec = 0;
        for (const p of selectedChain) {
          const rErr = Math.abs(p.delta - finalIntercept);
          if (rErr > maxLinearResidSec) maxLinearResidSec = rErr;
        }
      } else {
        let linearAccepted = false;
        if (selectedChain.length >= 3) {
          const rSpan = selectedChain[selectedChain.length - 1].rSec - selectedChain[0].rSec;
          if (rSpan >= 45.0) {
            let sW = 0, sR = 0, sY = 0;
            for (const p of selectedChain) { sW += p.rawWeight; sR += p.rawWeight * p.rSec; sY += p.rawWeight * p.wSec; }
            const meanR = sR / Math.max(1e-6, sW);
            const meanY = sY / Math.max(1e-6, sW);
            let num = 0, den = 0;
            for (const p of selectedChain) {
              const dr = p.rSec - meanR;
              num += p.rawWeight * dr * (p.wSec - meanY);
              den += p.rawWeight * dr * dr;
            }
            if (den > 10.0) {
              const estSlope = num / den;
              if (estSlope >= 0.975 && estSlope <= 1.025) {
                const estIc = meanY - estSlope * meanR;
                let maxResid = 0;
                for (const p of selectedChain) {
                  const err = Math.abs(p.wSec - (estSlope * p.rSec + estIc));
                  if (err > maxResid) maxResid = err;
                }
                if (maxResid <= 0.80) {
                  finalSlope = Math.abs(estSlope - 1.0) < 0.004 ? 1.0 : estSlope;
                  finalIntercept = estIc;
                  maxLinearResidSec = maxResid;
                  linearAccepted = true;
                }
              }
            }
          }
        }
        if (!linearAccepted) {
          hasPiecewiseBreak = true;
          finalSlope = 1.0;
          const sortedOffs = chainOffsets.slice().sort((a, b) => a - b);
          finalIntercept = sortedOffs[Math.floor(sortedOffs.length / 2)];
        }
      }

      const priorTime = (rSec) => {
        if (!hasPiecewiseBreak) return Math.max(0, finalSlope * rSec + finalIntercept);
        const firstA = selectedChain[0];
        const lastA = selectedChain[selectedChain.length - 1];
        if (rSec <= firstA.rSec) return Math.max(0, firstA.wSec + (rSec - firstA.rSec));
        if (rSec >= lastA.rSec) return Math.max(0, lastA.wSec + (rSec - lastA.rSec));
        for (let k = 0; k < selectedChain.length - 1; k++) {
          const a = selectedChain[k];
          const b = selectedChain[k + 1];
          if (rSec >= a.rSec && rSec <= b.rSec) {
            const t = (rSec - a.rSec) / Math.max(0.01, b.rSec - a.rSec);
            return Math.max(0, a.wSec + t * (b.wSec - a.wSec));
          }
        }
        return Math.max(0, rSec + finalIntercept);
      };

      // Etapa 3: LCS monotónica palabra a palabra con filas deslizantes (cubre canciones completas de hasta 1250 palabras)
      const CORRIDOR_SEC = 5.5;
      const activeR = [];
      for (let i = 0; i < R.length; i++) {
        const pT = priorTime(R[i].rawStartSec);
        let lo = 0, hi = W.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (W[mid].startSec < pT - CORRIDOR_SEC) lo = mid + 1;
          else hi = mid;
        }
        if (lo < W.length && Math.abs(W[lo].startSec - pT) <= CORRIDOR_SEC) {
          activeR.push({ r: R[i], priorSec: pT });
        }
      }

      const matchedWordByRIdx = new Map();
      if (activeR.length >= 2 && W.length >= 2) {
        const P = Math.min(activeR.length, 1250);
        const Q = Math.min(W.length, 1250);
        const cols = Q + 1;
        let prevRow = new Float32Array(cols);
        let curRow = new Float32Array(cols);
        const dir = new Uint8Array((P + 1) * cols);

        for (let i = 1; i <= P; i++) {
          const { r: rTok, priorSec } = activeR[i - 1];
          const rowOff = i * cols;
          curRow[0] = 0;
          for (let j = 1; j <= Q; j++) {
            let best = prevRow[j];
            let d = 0;
            const left = curRow[j - 1];
            if (left > best) { best = left; d = 1; }
            const wTok = W[j - 1];
            const dtErr = Math.abs(wTok.startSec - priorSec);
            if (dtErr <= CORRIDOR_SEC) {
              const sim = wordSim(rTok, wTok);
              if (sim >= 0.66) {
                const gain = sim * (rTok.isStop ? 0.55 : 1.25) - dtErr * 0.085;
                if (gain > 0.15) {
                  const diag = prevRow[j - 1] + gain;
                  if (diag > best) { best = diag; d = 2; }
                }
              }
            }
            curRow[j] = best;
            dir[rowOff + j] = d;
          }
          const tmp = prevRow;
          prevRow = curRow;
          curRow = tmp;
        }

        let i = P;
        let j = Q;
        while (i > 0 && j > 0) {
          const d = dir[i * cols + j];
          if (d === 2) {
            const rTok = activeR[i - 1].r;
            const wTok = W[j - 1];
            matchedWordByRIdx.set(rTok.idx, { w: wTok, sim: wordSim(rTok, wTok) });
            i--;
            j--;
          } else if (d === 1) {
            j--;
          } else {
            i--;
          }
        }
      }

      // Micro-anclaje 100 Hz (10 ms) al ataque formántico vocal (vocalFormantFlux Mid/Side + vowelFlux) dentro de ±90 ms
      const hasFormantProf = Boolean(vocalProfile && vocalProfile.vocalFormantFlux && vocalProfile.vocalFormantFlux.length >= (vocalProfile.vocEnergyDb?.length || 0));
      const snapWordStartTo100HzOnset = (secVal, radSec = 0.09) => {
        if (!vocalProfile || !vocalProfile.vowelFlux || !vocalProfile.vocEnergyDb) return secVal;
        const fHz = vocalProfile.frameHz || 100;
        const nF = vocalProfile.vowelFlux.length;
        const centerF = Math.round(secVal * fHz);
        const radF = Math.max(2, Math.round(radSec * fHz));
        const fLo = Math.max(0, centerF - radF);
        const fHi = Math.min(nF - 1, centerF + radF);
        const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
        const vForm = vocalProfile.vocalFormantFlux;
        const vFlux = vocalProfile.vowelFlux;
        let bestF = centerF;
        let bestScore = -1e9;
        for (let f = fLo; f <= fHi; f++) {
          if (vocalProfile.vocEnergyDb[f] < thVoc - 3.5) continue;
          const dev = (f - centerF) / Math.max(1, radF);
          const fl = hasFormantProf ? ((vForm[f] || 0) * 0.68 + Math.min(6.0, vFlux[f] || 0) * 0.32) : (vFlux[f] || 0);
          const sc = fl * 1.45 - dev * dev * 0.95;
          if (sc > bestScore) { bestScore = sc; bestF = f; }
        }
        return bestScore > -1e8 ? (bestF / fHz) : secVal;
      };

      // Distribución 100 Hz con CDF de formantes vocales para palabras interiores sin match directo entre 2 anclas Whisper
      const distributeInteriorWordsWithFormantCdf = (wordObjs, tLo, tHi) => {
        const count = wordObjs.length;
        if (count === 0) return [];
        const weights = wordObjs.map((rTok) => {
          const syls = (this.karaokeService && typeof this.karaokeService._splitWordIntoNaturalPhoneticSyllables === 'function')
            ? this.karaokeService._splitWordIntoNaturalPhoneticSyllables(rTok.rawText)
            : [rTok.rawText];
          return Math.max(1.0, syls.length * 1.15 + rTok.rawText.length * 0.14);
        });
        const totalW = weights.reduce((a, b) => a + b, 0) || count;

        if (vocalProfile && vocalProfile.vocEnergyDb && (tHi - tLo) >= 0.24) {
          const fHz = vocalProfile.frameHz || 100;
          const vDb = vocalProfile.vocEnergyDb;
          const vFlux = vocalProfile.vowelFlux;
          const vForm = vocalProfile.vocalFormantFlux;
          const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
          const f0 = Math.max(0, Math.min(vDb.length - 1, Math.floor(tLo * fHz)));
          const f1 = Math.max(f0 + 1, Math.min(vDb.length - 1, Math.ceil(tHi * fHz)));
          const M = f1 - f0 + 1;
          if (M >= count * 4) {
            const cdf = new Float32Array(M + 1);
            for (let m = 0; m < M; m++) {
              const fAbs = f0 + m;
              const e = vDb[fAbs];
              const fl = hasFormantProf
                ? ((vForm[fAbs] || 0) * 0.65 + Math.min(6.0, vFlux ? (vFlux[fAbs] || 0) : 0) * 0.35)
                : (vFlux ? (vFlux[fAbs] || 0) : 0);
              const act = e >= thVoc - 2.0 ? (0.75 + Math.min(2.6, (e - (thVoc - 2.0)) * 0.20) + Math.min(2.5, fl * 0.36)) : 0.04;
              cdf[m + 1] = cdf[m] + act;
            }
            const totAct = cdf[M] || 1;
            const secAtFrac = (frac) => {
              const target = Math.max(0, Math.min(1, frac)) * totAct;
              let lo = 0, hi = M;
              while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (cdf[mid] < target) lo = mid + 1;
                else hi = mid;
              }
              return Math.max(tLo, Math.min(tHi, (f0 + lo) / fHz));
            };

            const res = [];
            let cumW = 0;
            let prevE = tLo;
            for (let k = 0; k < count; k++) {
              let ws = k === 0 ? tLo : Math.max(prevE, secAtFrac(cumW / totalW));
              if (k > 0) ws = Math.max(prevE, Math.min(tHi - (count - k) * 0.075, snapWordStartTo100HzOnset(ws, 0.05)));
              cumW += weights[k];
              const rawE = k === count - 1 ? tHi : secAtFrac(cumW / totalW);
              const we = Math.max(ws + 0.075, Math.min(tHi, rawE));
              res.push({ s: ws, e: we, anchored: false });
              prevE = we;
            }
            return res;
          }
        }

        const res = [];
        let cursor = tLo;
        for (let k = 0; k < count; k++) {
          const dSec = Math.max(0.075, (tHi - tLo) * (weights[k] / totalW));
          const ws = cursor;
          const we = k === count - 1 ? Math.max(ws + 0.075, tHi) : Math.max(ws + 0.075, ws + dSec - 0.008);
          res.push({ s: ws, e: we, anchored: false });
          cursor += dSec;
        }
        return res;
      };

      // Anclas por línea con mediana ponderada robusta
      const lineAnchors = new Array(rawLines.length).fill(null);
      let prevAnchoredEndSec = -1;
      let prevAnchoredIdx = -1;

      for (let li = 0; li < rawLines.length; li++) {
        const span = lineWordSpans[li];
        const hits = [];
        let contentHitCount = 0;
        for (let k = 0; k < span.count; k++) {
          const rIdx = span.startIdx + k;
          const m = matchedWordByRIdx.get(rIdx);
          if (m) {
            const rTok = R[rIdx];
            if (!rTok.isStop && m.sim >= 0.72) contentHitCount++;
            const snappedS = snapWordStartTo100HzOnset(m.w.startSec, 0.09);
            const snappedE = Math.max(snappedS + 0.11, m.w.endSec);
            hits.push({
              wi: k,
              rTok,
              startSec: snappedS,
              endSec: snappedE,
              sim: m.sim,
              isWinStartEdge: Boolean(m.w.isWinStartEdge),
              fromSegmentMode: Boolean(m.w.fromSegmentMode),
              isSegStart: Boolean(m.w.isSegStart),
              isSegEnd: Boolean(m.w.isSegEnd)
            });
          }
        }
        if (hits.length === 0) continue;
        if (contentHitCount === 0 && hits.length < 2) continue;

        const rl = rawLines[li];
        const expectedDur = Math.max(0.5, (rl.rawEnd - rl.rawStart) * finalSlope);
        const firstHit = hits[0];
        const lastHit = hits[hits.length - 1];

        const startEsts = hits.map((h) => ({
          val: Math.max(0, h.startSec - Math.max(0, (h.rTok.rawStartSec - rl.rawStart) * finalSlope)),
          w: (h.isWinStartEdge ? 0.35 : (!h.rTok.isStop ? 3.0 : 0.40)) * (h.wi === 0 && !h.rTok.isStop && !h.isWinStartEdge ? 1.5 : 1.0)
        })).sort((a, b) => a.val - b.val);
        const totalEstW = startEsts.reduce((s, e) => s + e.w, 0) || 1;
        let accEstW = 0;
        let medEstStart = startEsts[0].val;
        for (const e of startEsts) {
          accEstW += e.w;
          if (accEstW >= totalEstW * 0.5) { medEstStart = e.val; break; }
        }
        const firstHitEst = firstHit.wi === 0
          ? firstHit.startSec
          : Math.max(0, firstHit.startSec - Math.max(0, (firstHit.rTok.rawStartSec - rl.rawStart) * finalSlope));
        const isWinEdgeEarlyOutlier = Boolean(firstHit.wi === 0 && firstHit.isWinStartEdge && hits.length >= 2 && (medEstStart - firstHit.startSec) > 0.42);
        const isEarlyStopwordOutlier = Boolean(firstHit.wi === 0 && firstHit.rTok.isStop && hits.length >= 2 && (medEstStart - firstHit.startSec) > 1.35);
        const isMidLineFirstOutlier = Boolean(firstHit.wi > 0 && hits.length >= 3 && Math.abs(firstHitEst - medEstStart) > 1.1);
        const estStart = (isWinEdgeEarlyOutlier || isEarlyStopwordOutlier || isMidLineFirstOutlier) ? medEstStart : firstHitEst;
        const estEnd = (lastHit.wi === span.count - 1)
          ? lastHit.endSec
          : Math.max(estStart + 0.55, lastHit.endSec + Math.max(0, (rl.rawEnd - lastHit.rTok.rawEndSec) * finalSlope));

        if (hits.length === 1 && firstHit.wi > 0) {
          const pStart = priorTime(rl.rawStart);
          if ((prevAnchoredEndSec > 0 && estStart < prevAnchoredEndSec - 0.35) || Math.abs(estStart - pStart) > 2.5) continue;
        }
        if (prevAnchoredIdx >= 0 && prevAnchoredEndSec > 0 && estStart < prevAnchoredEndSec - 1.05) {
          const prevA = lineAnchors[prevAnchoredIdx];
          const curOff = Math.max(0, estStart) - rl.rawStart;
          const rawGapFromPrev = rl.rawStart - rawLines[prevAnchoredIdx].rawEnd;
          if (prevA && rawGapFromPrev >= -0.25 && rawGapFromPrev <= 4.0 && (curOff - prevA.offsetSec) < -1.60) continue;
        }

        const clampedEnd = Math.max(estStart + 0.45, Math.min(estStart + Math.max(expectedDur * 1.6, 8.0), estEnd));
        lineAnchors[li] = {
          startSec: Math.max(0, estStart),
          endSec: clampedEnd,
          offsetSec: Math.max(0, estStart) - rl.rawStart,
          contentHitCount,
          hits
        };
        prevAnchoredEndSec = clampedEnd;
        prevAnchoredIdx = li;
      }

      // Guardia anti-deriva de estrofas:
      // 1) Guardia global uniforme: si >= 2 cubetas ya confirmaron tempo/offset uniforme (<= 0.85s),
      //    descartar anclas débiles (<= 2 palabras de contenido) desviadas > 1.65s respecto a priorTime.
      if (selectedChain.length >= 2 && !hasPiecewiseBreak && bucketSpreadSec <= 0.85) {
        for (let li = 0; li < rawLines.length; li++) {
          const a = lineAnchors[li];
          if (!a || a.contentHitCount > 2) continue;
          const pStart = priorTime(rawLines[li].rawStart);
          if (Math.abs(a.startSec - pStart) > 1.65) {
            lineAnchors[li] = null;
          }
        }
      }

      // 2) Consenso por estrofa (agrupando versos separados por pausas >= 2.2s):
      //    evita que 1 ó 2 coincidencias ruidosas de Whisper arrastren toda una estrofa sin anclar.
      const stanzas = [];
      for (let li = 0; li < rawLines.length; li++) {
        if (li === 0 || (rawLines[li].rawStart - rawLines[li - 1].rawEnd) >= 2.2) {
          stanzas.push([li]);
        } else {
          stanzas[stanzas.length - 1].push(li);
        }
      }
      const computeWeightedMedianOffset = (indices) => {
        const items = [];
        let totalW = 0;
        for (const li of indices) {
          const a = lineAnchors[li];
          if (!a) continue;
          const w = Math.max(1, a.contentHitCount * 2 + (a.hits[0]?.wi === 0 ? 1 : 0));
          items.push({ off: a.offsetSec, w });
          totalW += w;
        }
        if (items.length === 0) return null;
        items.sort((x, y) => x.off - y.off);
        let acc = 0;
        for (const it of items) {
          acc += it.w;
          if (acc >= totalW * 0.5) return it.off;
        }
        return items[items.length - 1].off;
      };
      for (const stLines of stanzas) {
        const stAnch = stLines.filter((li) => Boolean(lineAnchors[li]));
        if (stAnch.length < 2) continue;
        const stMedOff = computeWeightedMedianOffset(stAnch);
        if (stMedOff === null) continue;
        for (const li of stAnch) {
          const a = lineAnchors[li];
          if (a && a.contentHitCount <= 2 && Math.abs(a.offsetSec - stMedOff) > 1.35) {
            lineAnchors[li] = null;
          }
        }
      }
      // 2b) Si una estrofa queda con una sola ancla muy débil que contradice > 1.85s a las estrofas vecinas concordantes, descartarla
      const strongStanzaMedians = stanzas.map((stLines) => {
        const stAnch = stLines.filter((li) => Boolean(lineAnchors[li]));
        const totalContent = stAnch.reduce((s, li) => s + (lineAnchors[li]?.contentHitCount || 0), 0);
        if (stAnch.length >= 2 || totalContent >= 3) return computeWeightedMedianOffset(stAnch);
        return null;
      });
      for (let si = 0; si < stanzas.length; si++) {
        const stAnch = stanzas[si].filter((li) => Boolean(lineAnchors[li]));
        if (stAnch.length !== 1) continue;
        const onlyLi = stAnch[0];
        const a = lineAnchors[onlyLi];
        if (!a || a.contentHitCount > 1 || a.hits.length > 2) continue;
        let prevMed = null;
        let nextMed = null;
        for (let p = si - 1; p >= 0; p--) {
          if (strongStanzaMedians[p] !== null) { prevMed = strongStanzaMedians[p]; break; }
        }
        for (let n = si + 1; n < stanzas.length; n++) {
          if (strongStanzaMedians[n] !== null) { nextMed = strongStanzaMedians[n]; break; }
        }
        if (prevMed !== null && nextMed !== null && Math.abs(prevMed - nextMed) <= 1.25) {
          if (Math.abs(a.offsetSec - 0.5 * (prevMed + nextMed)) > 1.85) {
            lineAnchors[onlyLi] = null;
          }
        }
      }

      // 3) Filtro reforzado de picos aislados (3 puntos interior hasta contentHitCount <= 2 + extremos)
      let anchoredIndices = [];
      for (let li = 0; li < rawLines.length; li++) {
        if (lineAnchors[li]) anchoredIndices.push(li);
      }
      if (anchoredIndices.length >= 3) {
        const toDrop = [];
        for (let k = 1; k < anchoredIndices.length - 1; k++) {
          const prevAi = anchoredIndices[k - 1];
          const curAi = anchoredIndices[k];
          const nextAi = anchoredIndices[k + 1];
          const curA = lineAnchors[curAi];
          if (curA.contentHitCount > 2) continue;
          if (rawLines[nextAi].rawStart - rawLines[prevAi].rawStart > 24.0) continue;
          const prevOff = lineAnchors[prevAi].offsetSec;
          const nextOff = lineAnchors[nextAi].offsetSec;
          if (Math.abs(prevOff - nextOff) <= 1.25 && Math.abs(curA.offsetSec - 0.5 * (prevOff + nextOff)) > 1.75) {
            toDrop.push(curAi);
          }
        }
        const checkEdgeSpike = (edgeAi, n1Ai, n2Ai, gapBetweenEdgeAndN1) => {
          const eA = lineAnchors[edgeAi];
          if (!eA || eA.contentHitCount > 2 || gapBetweenEdgeAndN1 >= 3.5) return;
          if (Math.abs(rawLines[edgeAi].rawStart - rawLines[n2Ai].rawStart) > 24.0) return;
          const off1 = lineAnchors[n1Ai].offsetSec;
          const off2 = lineAnchors[n2Ai].offsetSec;
          if (Math.abs(off1 - off2) <= 1.35 && Math.abs(eA.offsetSec - 0.5 * (off1 + off2)) > 2.1) {
            toDrop.push(edgeAi);
          }
        };
        const nAnch = anchoredIndices.length;
        checkEdgeSpike(anchoredIndices[0], anchoredIndices[1], anchoredIndices[2], Math.max(0, rawLines[anchoredIndices[1]].rawStart - rawLines[anchoredIndices[0]].rawEnd));
        checkEdgeSpike(anchoredIndices[nAnch - 1], anchoredIndices[nAnch - 2], anchoredIndices[nAnch - 3], Math.max(0, rawLines[anchoredIndices[nAnch - 1]].rawStart - rawLines[anchoredIndices[nAnch - 2]].rawEnd));

        for (const dropIdx of toDrop) lineAnchors[dropIdx] = null;
        if (toDrop.length > 0) {
          anchoredIndices = [];
          for (let li = 0; li < rawLines.length; li++) {
            if (lineAnchors[li]) anchoredIndices.push(li);
          }
        }
      }

      // Barrera estricta anti-falso-bloqueo
      const anchoredLineCount = anchoredIndices.length;
      let matchedContentWords = 0;
      const survivingRIndices = [];
      for (const ai of anchoredIndices) {
        const a = lineAnchors[ai];
        matchedContentWords += a.contentHitCount;
        for (const h of a.hits) survivingRIndices.push(h.rTok.idx);
      }
      survivingRIndices.sort((a, b) => a - b);
      let consecutivePhrasePairs = 0;
      for (let k = 1; k < survivingRIndices.length; k++) {
        if (survivingRIndices[k] - survivingRIndices[k - 1] <= 2) consecutivePhrasePairs++;
      }
      const totalPhraseHits = Math.max(consecutivePhrasePairs, selectedChain.reduce((s, p) => s + p.phraseHits, 0));
      const bucketCount = selectedChain.length;

      const passesStrictWordLock = bucketCount >= 2
        ? (anchoredLineCount >= 2 && matchedContentWords >= 4 && (totalPhraseHits >= 2 || matchedContentWords >= 6))
        : (
            (anchoredLineCount >= 3 && matchedContentWords >= 5 && totalPhraseHits >= 2) ||
            (rawLines.length <= 6 && anchoredLineCount >= 2 && matchedContentWords >= 4 && totalPhraseHits >= 2)
          );

      if (!passesStrictWordLock) {
        return {
          ...emptyResult,
          anchoredLines: anchoredLineCount,
          matchedWords: matchedWordByRIdx.size,
          matchedContentWords,
          bucketSpreadSec: +bucketSpreadSec.toFixed(2),
          maxLinearResidSec: +maxLinearResidSec.toFixed(2),
          bucketSpanSec: +bucketSpanSec.toFixed(1),
          bucketCount
        };
      }

      // Curva por tramos consciente de pausas entre estrofas para líneas sin ancla directa
      const intervalSplitCache = new Map();
      const getIntervalSplitIdx = (prevIdx, nextIdx, offDelta = 0) => {
        const cKey = `${prevIdx}_${nextIdx}_${offDelta > 2.0 ? 1 : 0}`;
        if (intervalSplitCache.has(cKey)) return intervalSplitCache.get(cKey);
        const gaps = [];
        let maxGap = -1, maxGapIdx = -1, minGap = 9999, minGapIdx = -1, crushedCount = 0;
        for (let k = prevIdx; k < nextIdx; k++) {
          const g = Math.max(0, rawLines[k + 1].rawStart - rawLines[k].rawEnd);
          gaps.push(g);
          if (g > maxGap) { maxGap = g; maxGapIdx = k; }
          if (g < minGap) { minGap = g; minGapIdx = k; }
          if (g <= 0.28) crushedCount++;
        }
        const sortedG = gaps.slice().sort((a, b) => a - b);
        const medGap = sortedG[Math.floor(sortedG.length / 2)] || 0;
        let splitK = (maxGapIdx >= 0 && maxGap >= Math.max(1.30, medGap * 1.15)) ? maxGapIdx : -1;
        if (splitK < 0 && offDelta > 2.0 && crushedCount === 1 && minGapIdx >= 0 && minGap <= 0.28 && medGap >= 0.85) splitK = minGapIdx;
        intervalSplitCache.set(cKey, splitK);
        return splitK;
      };

      const getConcordantEdgeOffset = (isTrailing) => {
        const nA = anchoredIndices.length;
        const edgeAi = isTrailing ? anchoredIndices[nA - 1] : anchoredIndices[0];
        const edgeOff = lineAnchors[edgeAi].offsetSec;
        const edgeRaw = rawLines[edgeAi].rawStart;
        const vals = [edgeOff];
        for (let step = 1; step <= 2; step++) {
          const idxPos = isTrailing ? (nA - 1 - step) : step;
          if (idxPos < 0 || idxPos >= nA) break;
          const ai = anchoredIndices[idxPos];
          if (Math.abs(rawLines[ai].rawStart - edgeRaw) > 22.0) break;
          const off = lineAnchors[ai].offsetSec;
          if (Math.abs(off - edgeOff) <= 1.2) vals.push(off);
          else break;
        }
        vals.sort((a, b) => a - b);
        return vals[Math.floor(vals.length / 2)];
      };
      const leadingEdgeOff = getConcordantEdgeOffset(false);
      const trailingEdgeOff = getConcordantEdgeOffset(true);

      const getUnanchoredStartSec = (li) => {
        const rl = rawLines[li];
        const firstAi = anchoredIndices[0];
        const lastAi = anchoredIndices[anchoredIndices.length - 1];
        if (li < firstAi) {
          if (!hasPiecewiseBreak && finalSlope !== 1.0) {
            return Math.max(0, priorTime(rl.rawStart) + (lineAnchors[firstAi].startSec - priorTime(rawLines[firstAi].rawStart)));
          }
          return Math.max(0, rl.rawStart + leadingEdgeOff);
        }
        if (li > lastAi) {
          if (!hasPiecewiseBreak && finalSlope !== 1.0) {
            return Math.max(0, priorTime(rl.rawStart) + (lineAnchors[lastAi].startSec - priorTime(rawLines[lastAi].rawStart)));
          }
          return Math.max(0, rl.rawStart + trailingEdgeOff);
        }
        let prevIdx = firstAi;
        let nextIdx = lastAi;
        for (let k = 0; k < anchoredIndices.length; k++) {
          const ai = anchoredIndices[k];
          if (ai < li) prevIdx = ai;
          else if (ai > li) { nextIdx = ai; break; }
        }
        const offPrev = lineAnchors[prevIdx].offsetSec;
        const offNext = lineAnchors[nextIdx].offsetSec;
        if (Math.abs(offNext - offPrev) > 2.4) {
          const splitK = getIntervalSplitIdx(prevIdx, nextIdx, offNext - offPrev);
          if (splitK >= 0) return Math.max(0, rl.rawStart + (li <= splitK ? offPrev : offNext));
        }
        const t = (rl.rawStart - rawLines[prevIdx].rawStart) / Math.max(0.05, rawLines[nextIdx].rawStart - rawLines[prevIdx].rawStart);
        return Math.max(0, rl.rawStart + offPrev + t * (offNext - offPrev));
      };

      const draftLines = new Array(rawLines.length);
      for (let li = 0; li < rawLines.length; li++) {
        const rl = rawLines[li];
        const anchor = lineAnchors[li];
        if (anchor) {
          draftLines[li] = { startSec: anchor.startSec, endSec: anchor.endSec, anchor };
        } else {
          const s = getUnanchoredStartSec(li);
          const dur = Math.max(0.55, (rl.rawEnd - rl.rawStart) * finalSlope);
          draftLines[li] = { startSec: s, endSec: Math.min(actualDurSec > 10 ? actualDurSec : 9999, s + dur), anchor: null };
        }
      }

      // Micro-ajuste acotado (±0.42s) a ataque vocal tras pausa usando STFT formantes + armónicos + vocalProb (100 Hz)
      if (vocalProfile && vocalProfile.vocEnergyDb && vocalProfile.vocalHarmonicDb && vocalProfile.vocEnergyDb.length >= 40) {
        const fHz = vocalProfile.frameHz || 100;
        const nF = vocalProfile.vocEnergyDb.length;
        const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
        const thH = Number.isFinite(vocalProfile.thHarmDb) ? vocalProfile.thHarmDb : -30;
        const vDb = vocalProfile.vocEnergyDb;
        const vHarm = vocalProfile.vocalHarmonicDb;
        const vProb = vocalProfile.vocalProb;
        const vForm = vocalProfile.vocalFormantFlux;
        const vFlux = vocalProfile.vowelFlux;

        for (let li = 0; li < draftLines.length; li++) {
          const dl = draftLines[li];
          const rl = rawLines[li];
          const hasDirectFirstWord = Boolean(dl.anchor && dl.anchor.hits && dl.anchor.hits.length > 0 && dl.anchor.hits[0].wi === 0 && !dl.anchor.hits[0].fromSegmentMode);
          if (hasDirectFirstWord) continue;
          const rawGapBefore = li === 0 ? 9.9 : (rl.rawStart - rawLines[li - 1].rawEnd);
          if (rawGapBefore < 0.45) continue;

          const prevBound = li > 0 ? (draftLines[li - 1].endSec + 0.05) : 0;
          const nextBound = (li + 1 < draftLines.length) ? (draftLines[li + 1].startSec - 0.35) : (actualDurSec > 10 ? actualDurSec - 0.35 : 9999);
          const maxShiftFwd = dl.anchor ? Math.min(0.32, Math.max(0, dl.anchor.hits[0].startSec - dl.startSec - 0.08)) : 0.42;
          const searchLo = Math.max(prevBound, dl.startSec - 0.42);
          const searchHi = Math.min(nextBound, dl.startSec + maxShiftFwd);
          if (searchHi <= searchLo + 0.05) continue;

          const fLo = Math.max(24, Math.floor(searchLo * fHz));
          const fHi = Math.min(nF - 20, Math.ceil(searchHi * fHz));
          if (fHi <= fLo) continue;

          let bestF = -1;
          let bestScore = 7.5;
          for (let f = fLo; f <= fHi; f++) {
            const probOk = !vProb || vProb[f] >= 0.42;
            if (vDb[f] < thVoc - 1.5 || vHarm[f] < thH - 1.5 || !probOk) continue;
            let preSum = 0, preVoiced = 0;
            for (let k = f - 20; k < f - 3; k++) {
              preSum += vDb[k];
              if (vHarm[k] >= thH && (!vProb || vProb[k] >= 0.46)) preVoiced++;
            }
            if (preVoiced > 4) continue;
            let postSum = 0, postVoiced = 0;
            for (let k = f; k < f + 18; k++) {
              postSum += vDb[k];
              if (vHarm[k] >= thH - 1.5 && (!vProb || vProb[k] >= 0.40)) postVoiced++;
            }
            if (postVoiced < 8) continue;
            const postMean = postSum / 18;
            const contrast = postMean - (preSum / 17);
            if (postMean < thVoc - 0.5 || contrast < 4.5) continue;
            const shiftSec = (f / fHz) - dl.startSec;
            const flux = hasFormantProf ? ((vForm[f] || 0) * 0.65 + Math.min(6.0, vFlux ? vFlux[f] : 0) * 0.35) : (vFlux ? vFlux[f] : 0);
            const score = contrast * 1.35 + flux * 1.15 - Math.abs(shiftSec) * 6.0;
            if (score > bestScore) { bestScore = score; bestF = f; }
          }
          if (bestF !== -1) {
            const snappedStart = +(bestF / fHz).toFixed(3);
            const deltaS = snappedStart - dl.startSec;
            dl.startSec = snappedStart;
            if (!dl.anchor) {
              dl.endSec = Math.max(dl.startSec + 0.45, Math.min(nextBound + 0.30, dl.endSec + deltaS));
            }
          }
        }
      }

      for (let li = 1; li < draftLines.length; li++) {
        const minStart = draftLines[li - 1].startSec + 0.25;
        if (draftLines[li].startSec < minStart) draftLines[li].startSec = minStart;
        if (draftLines[li - 1].endSec > draftLines[li].startSec - 0.03) {
          draftLines[li - 1].endSec = Math.max(draftLines[li - 1].startSec + 0.22, draftLines[li].startSec - 0.03);
        }
        if (draftLines[li].endSec <= draftLines[li].startSec + 0.22) {
          draftLines[li].endSec = draftLines[li].startSec + 0.45;
        }
      }

      const finalLines = [];
      const unanchoredIndicesToDsp = [];
      const unanchoredDraftObjs = [];

      for (let li = 0; li < rawLines.length; li++) {
        const rl = rawLines[li];
        const dl = draftLines[li];
        const span = lineWordSpans[li];
        const isSegmentOnlyAnchor = Boolean(
          dl.anchor &&
          Array.isArray(dl.anchor.hits) &&
          dl.anchor.hits.length > 0 &&
          dl.anchor.hits.every(h => h.fromSegmentMode)
        );

        if (dl.anchor && span.count > 0 && !isSegmentOnlyAnchor) {
          const hitMap = new Map();
          for (const h of dl.anchor.hits) hitMap.set(h.wi, h);

          const wordTimes = new Array(span.count);
          for (let wi = 0; wi < span.count; wi++) {
            const h = hitMap.get(wi);
            if (h) {
              wordTimes[wi] = { s: Math.max(dl.startSec, h.startSec), e: Math.min(dl.endSec, h.endSec), anchored: true };
            }
          }

          let wi = 0;
          while (wi < span.count) {
            if (wordTimes[wi]) { wi++; continue; }
            const segStartWi = wi;
            while (wi < span.count && !wordTimes[wi]) wi++;
            const segEndWi = wi - 1;
            const tLo = segStartWi > 0 && wordTimes[segStartWi - 1]
              ? Math.max(dl.startSec, wordTimes[segStartWi - 1].e + 0.012)
              : dl.startSec;
            const tHi = (segEndWi + 1 < span.count && wordTimes[segEndWi + 1])
              ? Math.max(tLo + 0.12, wordTimes[segEndWi + 1].s - 0.012)
              : Math.max(tLo + 0.16, dl.endSec);

            const segWords = [];
            for (let k = segStartWi; k <= segEndWi; k++) segWords.push(R[span.startIdx + k]);
            const filled = distributeInteriorWordsWithFormantCdf(segWords, tLo, tHi);
            for (let k = segStartWi; k <= segEndWi; k++) {
              wordTimes[k] = filled[k - segStartWi];
            }
          }

          const nextLineStartBound = (li + 1 < draftLines.length)
            ? Math.max(dl.endSec, draftLines[li + 1].startSec - 0.05)
            : Math.min(actualDurSec > 10 ? actualDurSec : 9999, dl.endSec + 5.5);
          const syls = [];
          let prevEnd = dl.startSec;
          for (let k = 0; k < span.count; k++) {
            const wt = wordTimes[k];
            const ws = Math.max(prevEnd, wt.s);
            let we = Math.max(ws + 0.085, wt.e);
            if (k === span.count - 1 && vocalProfile && vocalProfile.vocEnergyDb) {
              const estWordSyls = Math.max(1, Math.round(R[span.startIdx + k].rawText.length / 2.5));
              if ((we - ws) >= 1.15) {
                we = this._findPhraseVocalEndSec(vocalProfile, ws, Math.min(nextLineStartBound, we), Math.min(nextLineStartBound, ws + 6.5), Math.max(0.95, we - ws), estWordSyls);
              } else if ((nextLineStartBound - we) >= 0.22) {
                we = this._extendVoicedTailSec(vocalProfile, ws, we, Math.min(nextLineStartBound, ws + 6.5), Math.max(0.85, we - ws));
              }
            }
            prevEnd = we;
            const wSyls = this._splitWordAndAlignSyllables100Hz(R[span.startIdx + k].rawText, ws, we, vocalProfile, opts?.langHint || '');
            for (const sObj of wSyls) syls.push(sObj);
          }

          if (syls.length > 0) {
            syls[syls.length - 1].displayText = String(syls[syls.length - 1].displayText || '').trimEnd();
          }
          const lineStartFinal = syls.length > 0 ? syls[0].startSec : +dl.startSec.toFixed(3);
          const lineEndFinal = syls.length > 0 ? syls[syls.length - 1].endSec : +dl.endSec.toFixed(3);
          finalLines.push({
            ...rl.origRef,
            _rawLrcTimeSec: rl.rawStart,
            _rawLrcEndTimeSec: rl.rawEnd,
            _origTimeSec: lineStartFinal,
            _voiceSynced: true,
            _whisperRefined: true,
            _hasFullFormantSyllables: hasFormantProf,
            _hasAcousticGeneratedWords: false,
            hasNativeWordTiming: syls.length >= 2,
            timeSec: lineStartFinal,
            endTimeSec: lineEndFinal,
            text: rl.text,
            words: syls.map(s => ({ timeSec: s.startSec, endSec: s.endSec, text: s.displayText })),
            acousticSyllables: syls.map(s => ({
              time: Math.round(s.startSec * 1000),
              dur: Math.max(60, Math.round((s.endSec - s.startSec) * 1000)),
              text: s.displayText
            }))
          });
        } else {
          const hardNextSec = (li + 1 < draftLines.length) ? draftLines[li + 1].startSec : undefined;
          const wordAnchors = (dl.anchor && Array.isArray(dl.anchor.hits) && dl.anchor.hits.length > 0)
            ? dl.anchor.hits.map((h) => ({
                wordIdx: h.wi,
                startSec: +Math.max(dl.startSec - 0.14, Math.min(dl.endSec, h.startSec)).toFixed(3),
                endSec: +Math.max(dl.startSec + 0.08, Math.min(dl.endSec + 0.14, h.endSec)).toFixed(3),
                isSegStart: Boolean(h.isSegStart),
                isSegEnd: Boolean(h.isSegEnd),
                sim: Number(h.sim) || 0.8,
                strength: h.isSegStart ? 1.0 : (!h.fromSegmentMode ? 0.95 : (!h.rTok?.isStop ? 0.58 : 0.34))
              }))
            : null;
          const placeholderObj = {
            ...rl.origRef,
            _rawLrcTimeSec: rl.rawStart,
            _rawLrcEndTimeSec: rl.rawEnd,
            _origTimeSec: +dl.startSec.toFixed(3),
            _voiceSynced: true,
            _whisperRefined: true,
            _fromSegmentWhisper: isSegmentOnlyAnchor,
            _wordAnchors: wordAnchors,
            _hardNextLineStartSec: Number.isFinite(hardNextSec) ? +hardNextSec.toFixed(3) : undefined,
            timeSec: +dl.startSec.toFixed(3),
            endTimeSec: +dl.endSec.toFixed(3),
            text: rl.text
          };
          unanchoredIndicesToDsp.push(finalLines.length);
          unanchoredDraftObjs.push(placeholderObj);
          finalLines.push(placeholderObj);
        }
      }

      if (unanchoredDraftObjs.length > 0) {
        const dspAlignedSubset = this._alignSyllablesWithVocalProfile(key, unanchoredDraftObjs, vocalProfile, actualDurSec, opts);
        for (let u = 0; u < unanchoredIndicesToDsp.length; u++) {
          const targetIdx = unanchoredIndicesToDsp[u];
          const alignedObj = dspAlignedSubset[u];
          if (alignedObj) {
            finalLines[targetIdx] = {
              ...finalLines[targetIdx],
              ...alignedObj,
              _rawLrcTimeSec: finalLines[targetIdx]._rawLrcTimeSec,
              _rawLrcEndTimeSec: finalLines[targetIdx]._rawLrcEndTimeSec,
              _voiceSynced: true,
              _whisperRefined: true,
              _hasFullFormantSyllables: hasFormantProf
            };
          }
        }
      }

      const sortedAnchorOffs = anchoredIndices.map(ai => lineAnchors[ai].offsetSec).sort((a, b) => a - b);
      const p10Off = sortedAnchorOffs[Math.floor((sortedAnchorOffs.length - 1) * 0.1)] || 0;
      const p90Off = sortedAnchorOffs[Math.ceil((sortedAnchorOffs.length - 1) * 0.9)] || 0;
      const spreadSec = +Math.max(bucketSpreadSec, p90Off - p10Off).toFixed(2);
      const isPiecewise = Boolean(hasPiecewiseBreak || (bucketCount >= 2 && bucketSpreadSec >= 0.90) || (bucketCount >= 3 && spreadSec >= 1.65));
      const representativeShift = +(sortedAnchorOffs[Math.floor(sortedAnchorOffs.length / 2)] || 0).toFixed(2);

      return {
        lines: finalLines,
        shiftSec: representativeShift,
        slope: +finalSlope.toFixed(4),
        anchoredLines: anchoredLineCount,
        matchedWords: matchedWordByRIdx.size,
        matchedContentWords,
        hasGlobalLock: true,
        isPiecewise,
        spreadSec,
        bucketSpreadSec: +bucketSpreadSec.toFixed(2),
        maxLinearResidSec: +maxLinearResidSec.toFixed(2),
        bucketSpanSec: +bucketSpanSec.toFixed(1),
        bucketCount
      };
    }

    /**
     * Alineación forzada de letra plana (sin timestamps) contra la voz transcrita + islas vocales 100 Hz.
     */
    _alignPlainLyricsWithWhisperAndIslands(key, plainLines, whisperWords, vocalProfile, actualDurSec = 195, opts = {}) {
      if (!Array.isArray(plainLines) || plainLines.length === 0) return [];
      const cleanPlain = plainLines
        .map((l) => ({ ...l, text: repairSpanishBrokenAccents(String(l?.text || '').trim()) }))
        .filter((l) => l.text.length >= 1 && !/^[\(\[♪♫]/.test(l.text));
      if (cleanPlain.length === 0) return [];

      const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '');
      const wordSim = (a, b) => {
        if (!a || !b) return 0;
        if (a === b) return a.length >= 4 ? 1.0 : (a.length >= 2 ? 0.72 : 0.35);
        if (a.length >= 4 && b.length >= 4 && (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4)))) return 0.80;
        if (a.length >= 3 && b.length >= 3 && Math.abs(a.length - b.length) <= 2) {
          let shared = 0;
          for (let i = 0; i < a.length - 1; i++) {
            if (b.includes(a.slice(i, i + 2))) shared++;
          }
          const sim = (2 * shared) / Math.max(2, (a.length - 1) + (b.length - 1));
          if (sim >= 0.68) return sim * 0.9;
        }
        return 0;
      };

      const lineWeights = cleanPlain.map((l) => {
        const ws = l.text.split(/\s+/).filter(Boolean);
        return Math.max(2, ws.reduce((acc, w) => acc + Math.max(1, Math.round(w.length / 2.6)), 0));
      });

      const pWords = [];
      for (let li = 0; li < cleanPlain.length && pWords.length < 900; li++) {
        const rawWs = cleanPlain[li].text.split(/\s+/).filter(Boolean);
        const totalChars = Math.max(1, rawWs.reduce((a, w) => a + w.length, 0));
        let cumChars = 0;
        for (let wi = 0; wi < rawWs.length && pWords.length < 900; wi++) {
          const nw = norm(rawWs[wi]);
          if (nw.length >= 2) {
            pWords.push({ norm: nw, lineIdx: li, fracInLine: cumChars / totalChars, endFracInLine: (cumChars + rawWs[wi].length) / totalChars });
          }
          cumChars += rawWs[wi].length;
        }
      }

      const wWords = Array.isArray(whisperWords)
        ? whisperWords
            .map((w) => ({
              norm: norm(w?.text),
              startSec: Number(w?.startSec) || 0,
              endSec: Number(w?.endSec) || ((Number(w?.startSec) || 0) + 0.35)
            }))
            .filter((w) => w.norm.length >= 2)
            .sort((a, b) => a.startSec - b.startSec)
            .slice(0, 900)
        : [];

      const lineAnchors = new Map();
      if (pWords.length >= 4 && wWords.length >= 4) {
        const P = pWords.length;
        const W = wWords.length;
        const cols = W + 1;
        let prevRow = new Float32Array(cols);
        let curRow = new Float32Array(cols);
        const dir = new Uint8Array((P + 1) * cols);

        for (let i = 1; i <= P; i++) {
          const pNorm = pWords[i - 1].norm;
          const rowOff = i * cols;
          curRow[0] = 0;
          for (let j = 1; j <= W; j++) {
            let best = prevRow[j];
            let d = 0;
            if (curRow[j - 1] > best) { best = curRow[j - 1]; d = 1; }
            const sim = wordSim(pNorm, wWords[j - 1].norm);
            if (sim >= 0.68) {
              const diag = prevRow[j - 1] + sim;
              if (diag > best) { best = diag; d = 2; }
            }
            curRow[j] = best;
            dir[rowOff + j] = d;
          }
          const tmp = prevRow; prevRow = curRow; curRow = tmp;
        }

        const matchedPairs = [];
        let ci = P, cj = W;
        while (ci > 0 && cj > 0) {
          const d = dir[ci * cols + cj];
          if (d === 2) { matchedPairs.push({ pw: pWords[ci - 1], ww: wWords[cj - 1] }); ci--; cj--; }
          else if (d === 1) cj--;
          else ci--;
        }
        matchedPairs.reverse();

        const perLine = new Map();
        for (const mp of matchedPairs) {
          if (!perLine.has(mp.pw.lineIdx)) perLine.set(mp.pw.lineIdx, []);
          perLine.get(mp.pw.lineIdx).push(mp);
        }

        const plainStopSet = new Set([
          'de', 'la', 'el', 'en', 'y', 'a', 'que', 'es', 'un', 'una', 'por', 'con', 'no', 'si', 'se', 'lo', 'le', 'me', 'te', 'mi', 'tu', 'su', 'al', 'del', 'las', 'los', 'ya', 'ni', 'o',
          'the', 'to', 'and', 'of', 'in', 'is', 'it', 'you', 'i', 'a', 'on', 'for', 'my', 'me', 'we', 'be', 'do', 'so', 'no', 'oh', 'ah', 'yeah', 'eh'
        ]);

        // Candidatos de ancla por línea con filtrado de racimo interno (evita que 2 palabras de estribillos distintos estiren una línea)
        const candAnchors = [];
        for (let li = 0; li < cleanPlain.length; li++) {
          let list = perLine.get(li);
          if (!list || list.length === 0) continue;
          const maxLineSpanSec = Math.max(7.5, lineWeights[li] * 0.85);
          if (list.length >= 2 && (list[list.length - 1].ww.startSec - list[0].ww.startSec) > maxLineSpanSec) {
            let bestCluster = [list[0]];
            let bestClusterScore = -1;
            for (let a = 0; a < list.length; a++) {
              const cluster = [];
              let cScore = 0;
              for (let b = a; b < list.length; b++) {
                if (list[b].ww.startSec - list[a].ww.startSec > 5.8) break;
                cluster.push(list[b]);
                cScore += (!plainStopSet.has(list[b].pw.norm) && list[b].pw.norm.length >= 3) ? 2.2 : 0.7;
              }
              if (cScore > bestClusterScore) {
                bestClusterScore = cScore;
                bestCluster = cluster;
              }
            }
            list = bestCluster;
          }

          let contentHits = 0;
          for (const mp of list) {
            if (mp.pw.norm.length >= 3 && !plainStopSet.has(mp.pw.norm)) contentHits++;
          }
          if (contentHits === 0 && list.length < 2) continue;

          const first = list[0];
          const last = list[list.length - 1];
          const estLineDur = Math.max(1.1, Math.min(4.8, lineWeights[li] * 0.25));
          let startSec = Math.max(0, first.ww.startSec - first.pw.fracInLine * estLineDur);
          let endSec = last.ww.endSec + Math.max(0, 1 - last.pw.endFracInLine) * estLineDur;
          if (list.length >= 2 && (last.pw.endFracInLine - first.pw.fracInLine) >= 0.28) {
            const boundedDur = Math.max(0.8, Math.min(5.5, (last.ww.endSec - first.ww.startSec) / Math.max(0.28, last.pw.endFracInLine - first.pw.fracInLine)));
            startSec = Math.max(0, first.ww.startSec - first.pw.fracInLine * boundedDur);
            endSec = startSec + boundedDur;
          }
          endSec = Math.max(startSec + 0.65, Math.min(actualDurSec - 0.2, endSec));
          const baseScore = contentHits * 2.5 + list.length * 0.9 + (list.length >= 2 ? 1.6 : 0);
          candAnchors.push({ li, startSec, endSec, contentHits, hitCount: list.length, baseScore });
        }

        // Cadena DP monotónica con validación de tasa vocal: impide que un falso acierto de estribillo
        // repetido (+40s) secuestre el cursor y desplace una estrofa entera.
        if (candAnchors.length >= 2) {
          const M = candAnchors.length;
          const dpScore = new Float64Array(M);
          const dpPrev = new Int32Array(M).fill(-1);

          for (let i = 0; i < M; i++) {
            const cur = candAnchors[i];
            let bestS = cur.baseScore;
            let bestP = -1;
            for (let p = 0; p < i; p++) {
              const prev = candAnchors[p];
              const dLines = cur.li - prev.li;
              if (dLines <= 0) continue;
              const dtStart = cur.startSec - prev.startSec;
              if (dtStart < dLines * 0.30 || cur.startSec < prev.endSec - 0.25) continue;
              const strongSupport = (cur.contentHits >= 2 || prev.contentHits >= 2);
              const maxSpanSec = strongSupport ? Math.max(22.0, dLines * 6.0 + 38.0) : (dLines * 6.2 + 9.0);
              if (dtStart > maxSpanSec) continue;

              const secPerLine = dtStart / dLines;
              let paceBonus = 0;
              if (secPerLine >= 0.85 && secPerLine <= 4.8) paceBonus = 1.6;
              else if (secPerLine >= 0.45 && secPerLine <= 7.5) paceBonus = 0.5;
              else paceBonus = -0.18 * Math.min(24.0, Math.abs(secPerLine - 3.0));

              const candS = dpScore[p] + cur.baseScore + paceBonus;
              if (candS > bestS) {
                bestS = candS;
                bestP = p;
              }
            }
            dpScore[i] = bestS;
            dpPrev[i] = bestP;
          }

          let bestEnd = 0;
          for (let i = 1; i < M; i++) {
            if (dpScore[i] > dpScore[bestEnd]) bestEnd = i;
          }
          const chain = [];
          let curIdx = bestEnd;
          while (curIdx >= 0) {
            chain.push(candAnchors[curIdx]);
            curIdx = dpPrev[curIdx];
          }
          chain.reverse();

          let prevEndBound = 0;
          for (const a of chain) {
            const s = Math.max(prevEndBound, a.startSec);
            const e = Math.max(s + 0.65, Math.min(actualDurSec - 0.2, a.endSec));
            lineAnchors.set(a.li, { startSec: s, endSec: e });
            prevEndBound = e + 0.04;
          }
        }
      }

      const islands = (vocalProfile && Array.isArray(vocalProfile.vocalIslands) && vocalProfile.vocalIslands.length > 0)
        ? vocalProfile.vocalIslands
        : [];
      const firstVocalSec = islands.length > 0
        ? Math.max(0, islands[0].startSec)
        : (Number.isFinite(vocalProfile?.firstVocalSec) ? Math.max(0, vocalProfile.firstVocalSec) : Math.min(8, actualDurSec * 0.06));
      const lastVocalEndSec = islands.length > 0
        ? Math.min(actualDurSec - 0.3, islands[islands.length - 1].endSec)
        : Math.max(firstVocalSec + 10, actualDurSec - 4);

      const anchoredLines = new Array(cleanPlain.length);
      if (lineAnchors.size >= 2) {
        const anchorIndices = Array.from(lineAnchors.keys()).sort((a, b) => a - b);
        const fillRange = (startIdx, endIdx, rangeStartSec, rangeEndSec) => {
          const count = endIdx - startIdx;
          if (count <= 0) return;
          let sumW = 0;
          for (let i = startIdx; i < endIdx; i++) sumW += lineWeights[i];
          const safeEnd = Math.max(rangeStartSec + count * 0.24, rangeEndSec);
          const avail = safeEnd - rangeStartSec;

          // Distribución consciente de pausas instrumentales usando CDF de actividad vocal a 100 Hz:
          // las líneas sin ancla directa saltan silencios/puentes instrumentales y caen sobre voz activa.
          if (vocalProfile && vocalProfile.vocEnergyDb && avail >= count * 0.95) {
            const fHz = vocalProfile.frameHz || 100;
            const vDb = vocalProfile.vocEnergyDb;
            const vProb = vocalProfile.vocalProb;
            const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
            const fLo = Math.max(0, Math.floor(rangeStartSec * fHz));
            const fHi = Math.min(vDb.length - 1, Math.ceil(safeEnd * fHz));
            const spanF = fHi - fLo + 1;
            if (spanF >= count * 8) {
              const cum = new Float64Array(spanF + 1);
              let voicedF = 0;
              for (let m = 0; m < spanF; m++) {
                const fAbs = fLo + m;
                const isVoc = vDb[fAbs] >= thVoc - 2.0 && (!vProb || vProb[fAbs] >= 0.36 || vDb[fAbs] >= thVoc + 2.5);
                if (isVoc) voicedF++;
                cum[m + 1] = cum[m] + (isVoc ? 1.0 : 0.015);
              }
              const totalCum = cum[spanF];
              const voicedSec = voicedF / fHz;
              if (voicedSec >= count * 0.42 && totalCum > 1.0) {
                const timeAtFrac = (frac) => {
                  const target = Math.max(0, Math.min(totalCum, frac * totalCum));
                  let lo = 0, hi = spanF;
                  while (lo < hi) {
                    const mid = (lo + hi) >> 1;
                    if (cum[mid] < target) lo = mid + 1;
                    else hi = mid;
                  }
                  return (fLo + lo) / fHz;
                };
                let accW = 0;
                for (let i = startIdx; i < endIdx; i++) {
                  const sFrac = accW / Math.max(1, sumW);
                  accW += lineWeights[i];
                  const eFrac = accW / Math.max(1, sumW);
                  const s = Math.max(rangeStartSec, timeAtFrac(sFrac));
                  const nextS = i + 1 < endIdx ? timeAtFrac(eFrac) : safeEnd;
                  const maxEnd = Math.min(actualDurSec - 0.15, Math.min(nextS - 0.04, s + Math.max(1.4, Math.min(4.8, lineWeights[i] * 0.34))));
                  const e = Math.max(s + 0.22, maxEnd);
                  anchoredLines[i] = {
                    ...cleanPlain[i],
                    _origTimeSec: +s.toFixed(2),
                    timeSec: +s.toFixed(2),
                    endTimeSec: +e.toFixed(2),
                    _isPlainOnly: false,
                    _isUnalignedPlainLyrics: false,
                    _whisperAlignedPlain: true
                  };
                }
                return;
              }
            }
          }

          const minStep = Math.min(0.55, avail / count);
          const extra = Math.max(0, avail - count * minStep);
          let cur = rangeStartSec;
          for (let i = startIdx; i < endIdx; i++) {
            const dur = minStep + extra * (lineWeights[i] / Math.max(1, sumW));
            const s = cur;
            const e = Math.min(actualDurSec - 0.15, cur + Math.min(dur * 0.92, 4.6));
            anchoredLines[i] = {
              ...cleanPlain[i],
              _origTimeSec: +s.toFixed(2),
              timeSec: +s.toFixed(2),
              endTimeSec: +Math.max(s + Math.min(0.50, Math.max(0.18, dur * 0.85)), e).toFixed(2),
              _isPlainOnly: false,
              _isUnalignedPlainLyrics: false,
              _whisperAlignedPlain: true
            };
            cur += dur;
          }
        };

        const firstAi = anchorIndices[0];
        if (firstAi > 0) {
          const firstAnchorStart = lineAnchors.get(firstAi).startSec;
          const leadStart = Math.max(0, Math.min(firstAnchorStart - firstAi * 2.8, firstVocalSec, firstAnchorStart - firstAi * 0.35));
          fillRange(0, firstAi, leadStart, Math.max(leadStart + firstAi * 0.24, firstAnchorStart - 0.06));
        }
        for (let aiPos = 0; aiPos < anchorIndices.length; aiPos++) {
          const idx = anchorIndices[aiPos];
          const anc = lineAnchors.get(idx);
          anchoredLines[idx] = {
            ...cleanPlain[idx],
            _origTimeSec: +anc.startSec.toFixed(2),
            timeSec: +anc.startSec.toFixed(2),
            endTimeSec: +anc.endSec.toFixed(2),
            _isPlainOnly: false,
            _isUnalignedPlainLyrics: false,
            _whisperAlignedPlain: true
          };
          if (aiPos + 1 < anchorIndices.length) {
            const nextIdx = anchorIndices[aiPos + 1];
            const gapCount = nextIdx - idx - 1;
            if (gapCount > 0) {
              const nextAnc = lineAnchors.get(nextIdx);
              const gapEnd = Math.max(anc.startSec + 0.28 + gapCount * 0.24, nextAnc.startSec - 0.05);
              const gapStart = Math.min(anc.endSec + 0.04, Math.max(anc.startSec + 0.24, gapEnd - gapCount * 0.28));
              if (anchoredLines[idx].endTimeSec > gapStart - 0.02) {
                anchoredLines[idx].endTimeSec = +Math.max(anc.startSec + 0.20, gapStart - 0.02).toFixed(2);
              }
              fillRange(idx + 1, nextIdx, gapStart, gapEnd);
            }
          }
        }
        const lastAi = anchorIndices[anchorIndices.length - 1];
        if (lastAi + 1 < cleanPlain.length) {
          const lastAnchorEnd = lineAnchors.get(lastAi).endSec;
          const tailEnd = Math.max(lastAnchorEnd + (cleanPlain.length - 1 - lastAi) * 1.4, lastVocalEndSec);
          fillRange(lastAi + 1, cleanPlain.length, lastAnchorEnd + 0.08, Math.min(actualDurSec - 0.2, tailEnd));
        }
      } else {
        return [];
      }

      const validAnchored = anchoredLines.filter(Boolean);
      for (let i = 1; i < validAnchored.length; i++) {
        const prev = validAnchored[i - 1];
        const cur = validAnchored[i];
        if (cur.timeSec < prev.timeSec + 0.22) {
          cur.timeSec = +(prev.timeSec + 0.22).toFixed(2);
          cur._origTimeSec = cur.timeSec;
        }
        if (prev.endTimeSec > cur.timeSec - 0.03) {
          prev.endTimeSec = +Math.max(prev.timeSec + 0.16, cur.timeSec - 0.03).toFixed(2);
        }
        if (cur.endTimeSec < cur.timeSec + 0.22) {
          cur.endTimeSec = +Math.min(actualDurSec - 0.12, cur.timeSec + 0.42).toFixed(2);
        }
      }
      return this._alignSyllablesWithVocalProfile(key, validAnchored, vocalProfile, actualDurSec, opts);
    }

    /**
     * Construye versos y sílabas a 10 ms directamente desde las palabras transcritas de la voz del cantante
     * cuando la pista no tiene letra externa disponible.
     */
    _buildLinesFromWhisperWordsAndDsp(whisperWords, vocalProfile, actualDurSec = 195, refLines = []) {
      if (!Array.isArray(whisperWords) || whisperWords.length === 0) return [];
      const refinedWords = this._refineWhisperWordsWithReferenceLexicon(whisperWords, refLines);
      const fHz = vocalProfile?.frameHz || 100;
      const thVoc = Number.isFinite(vocalProfile?.thVoc) ? vocalProfile.thVoc : -32;
      const hasForm = Boolean(vocalProfile && vocalProfile.vocalFormantFlux && vocalProfile.vocalFormantFlux.length >= (vocalProfile.vocEnergyDb?.length || 0));

      const snappedWords = [];
      let prevEnd = 0;
      for (let i = 0; i < refinedWords.length; i++) {
        const w = refinedWords[i];
        const txt = repairSpanishBrokenAccents(String(w.text || '').trim());
        if (!txt) continue;
        let sSec = Math.max(prevEnd, Number(w.startSec) || 0);
        let eSec = Math.max(sSec + 0.14, Number(w.endSec) || (sSec + 0.34));

        if (vocalProfile && vocalProfile.vocEnergyDb) {
          const search0 = Math.max(Math.ceil(prevEnd * fHz), Math.floor((sSec - 0.11) * fHz));
          const search1 = Math.min(vocalProfile.vocEnergyDb.length - 1, Math.ceil((sSec + 0.12) * fHz));
          let bestOnsetF = Math.round(sSec * fHz);
          let bestFlux = -1e9;
          for (let f = Math.max(0, search0); f <= search1; f++) {
            if (vocalProfile.vocEnergyDb[f] >= thVoc - 2.0) {
              const fl = hasForm ? ((vocalProfile.vocalFormantFlux[f] || 0) * 0.68 + Math.min(6.0, vocalProfile.vowelFlux[f] || 0) * 0.32) : (vocalProfile.vowelFlux[f] || 0);
              const sc = fl * 1.5 - Math.abs(f - sSec * fHz) * 0.08;
              if (sc > bestFlux) { bestFlux = sc; bestOnsetF = f; }
            }
          }
          sSec = Math.max(prevEnd, bestOnsetF / fHz);
          eSec = Math.max(sSec + 0.13, eSec);
        }

        snappedWords.push({ text: txt, startSec: +sSec.toFixed(3), endSec: +Math.min(actualDurSec, eSec).toFixed(3) });
        prevEnd = sSec + 0.06;
      }
      if (snappedWords.length === 0) return [];

      const lines = [];
      let curGroup = [];
      for (let i = 0; i < snappedWords.length; i++) {
        const w = snappedWords[i];
        if (curGroup.length === 0) { curGroup.push(w); continue; }
        const prevW = curGroup[curGroup.length - 1];
        const gap = w.startSec - prevW.endSec;
        const groupDur = w.endSec - curGroup[0].startSec;
        const prevEndedSentence = /[.?!;…]$/.test(String(prevW.text || '').trim());
        const prevEndedClause = /[,:]$/.test(String(prevW.text || '').trim());
        const curEndsSentence = /[.?!;…]$/.test(String(w.text || '').trim());
        const shouldBreak =
          gap >= 0.52 ||
          (prevEndedSentence && curGroup.length >= 2) ||
          (prevEndedClause && curGroup.length >= 5) ||
          (curGroup.length >= 9) ||
          (groupDur >= 4.4 && !curEndsSentence) ||
          (curGroup.length >= 7 && !curEndsSentence && groupDur >= 3.0);
        if (shouldBreak) { lines.push(curGroup); curGroup = [w]; }
        else { curGroup.push(w); }
      }
      if (curGroup.length > 0) lines.push(curGroup);

      return lines.map((wordGroup, li) => {
        const nextLineFirstStart = (li + 1 < lines.length && lines[li + 1][0])
          ? Math.max(wordGroup[wordGroup.length - 1].startSec + 0.28, lines[li + 1][0].startSec - 0.05)
          : Math.min(actualDurSec, wordGroup[wordGroup.length - 1].startSec + 6.5);
        const syls = [];
        for (let wi = 0; wi < wordGroup.length; wi++) {
          const w = wordGroup[wi];
          const nextW = wordGroup[wi + 1];
          let maxWordEnd = nextW ? Math.max(w.startSec + 0.11, Math.min(w.endSec, nextW.startSec - 0.012)) : w.endSec;
          if (!nextW && vocalProfile && vocalProfile.vocEnergyDb && (nextLineFirstStart - maxWordEnd) >= 0.22) {
            maxWordEnd = this._extendVoicedTailSec(vocalProfile, w.startSec, maxWordEnd, Math.min(nextLineFirstStart, w.startSec + 6.5), Math.max(0.80, maxWordEnd - w.startSec));
          }
          const wordSyls = this._splitWordAndAlignSyllables100Hz(w.text, w.startSec, maxWordEnd, vocalProfile);
          syls.push(...wordSyls);
        }
        if (syls.length > 0) syls[syls.length - 1].displayText = String(syls[syls.length - 1].displayText || '').trimEnd();
        const lineText = wordGroup.map(w => w.text).join(' ');
        const startSec = syls.length > 0 ? syls[0].startSec : wordGroup[0].startSec;
        const endSec = syls.length > 0 ? syls[syls.length - 1].endSec : wordGroup[wordGroup.length - 1].endSec;
        return {
          _origTimeSec: startSec,
          timeSec: startSec,
          endTimeSec: endSec,
          text: lineText,
          words: syls.map(s => ({ timeSec: s.startSec, endSec: s.endSec, text: s.displayText })),
          acousticSyllables: syls.map(s => ({ time: Math.round(s.startSec * 1000), dur: Math.max(60, Math.round((s.endSec - s.startSec) * 1000)), text: s.displayText })),
          hasNativeWordTiming: syls.length >= 2,
          _hasAcousticGeneratedWords: false,
          _isWhisperAudioDerived: true,
          _voiceSynced: true,
          _whisperRefined: true
        };
      });
    }

    /**
     * Alineación Viterbi-DTW silábica a 10 ms (100 Hz) sobre el perfil formántico Mid/Side
     * para versos sin ancla directa palabra a palabra (o cuando una ventana cayó a modo segmento).
     */
    _alignSyllablesWithVocalProfile(key, linesArr, vocalProfile, actualDurSec = 195, opts = {}) {
      if (!Array.isArray(linesArr) || linesArr.length === 0) return [];
      const langHint = String(opts?.langHint || '');
      const prioritySec = Number(opts?.prioritySec);
      const fastFarLinesOnly = Boolean(opts?.fastFarLinesOnly && Number.isFinite(prioritySec));

      const workLines = linesArr.map((l) => {
        if (!l) return l;
        const liveT = Number.isFinite(Number(l.timeSec)) ? Number(l.timeSec) : (Number(l._origTimeSec) || 0);
        return { ...l, timeSec: liveT, _origTimeSec: liveT };
      });

      const validIndices = [];
      for (let i = 0; i < workLines.length; i++) {
        const l = workLines[i];
        if (!l || l.isIntroCard || l.isMetadata || l.isCue) continue;
        const txt = repairSpanishBrokenAccents(String(l.text || '').trim());
        if (!txt || /^[\(\[♪♫]/.test(txt)) continue;
        validIndices.push(i);
      }

      const outLines = [];
      let prevLineEndSec = 0;
      const hasFullFormant = Boolean(vocalProfile && vocalProfile.hasFormantProfile && vocalProfile.vocalFormantFlux);

      for (let vi = 0; vi < validIndices.length; vi++) {
        const li = validIndices[vi];
        const line = workLines[li];
        const origTimeSec = Number.isFinite(Number(line.timeSec)) ? Number(line.timeSec) : (Number(line._origTimeSec) || 0);
        const cleanText = repairSpanishBrokenAccents(String(line.text || '').trim());
        const anchoredBaseSec = Math.max(0, Number(line.timeSec) || origTimeSec);

        const defaultEndSpan = Math.max(
          anchoredBaseSec + 7.2,
          Number.isFinite(Number(line.endTimeSec)) && Number(line.endTimeSec) > anchoredBaseSec ? (Number(line.endTimeSec) + 2.4) : (anchoredBaseSec + 7.2)
        );
        let nextAnchoredSec = Math.min(actualDurSec, defaultEndSpan);
        if (vi + 1 < validIndices.length) {
          const nextSec = Number(workLines[validIndices[vi + 1]].timeSec);
          if (Number.isFinite(nextSec)) nextAnchoredSec = Math.max(anchoredBaseSec + 0.50, nextSec);
        }
        if (Number.isFinite(Number(line._hardNextLineStartSec)) && Number(line._hardNextLineStartSec) > anchoredBaseSec + 0.45) {
          nextAnchoredSec = Math.min(nextAnchoredSec, Number(line._hardNextLineStartSec));
        }

        const rawStartSec = Math.min(nextAnchoredSec - 0.40, Math.max(anchoredBaseSec, Math.min(prevLineEndSec, anchoredBaseSec + 0.14)));
        const maxWindowEndSec = Math.max(rawStartSec + 0.42, Math.min(nextAnchoredSec - 0.04, rawStartSec + 11.0));

        const rawWords = cleanText.split(/\s+/).filter(Boolean);
        const estSylCount = (this.karaokeService && typeof this.karaokeService._splitWordIntoNaturalPhoneticSyllables === 'function')
          ? Math.max(2, rawWords.reduce((a, w) => a + this.karaokeService._splitWordIntoNaturalPhoneticSyllables(w, langHint).length, 0))
          : Math.max(2, rawWords.reduce((a, w) => a + Math.max(1, Math.round(w.length / 2.6)), 0));
        const naturalMaxDur = Math.max(0.85, Math.min(8.5, estSylCount * 0.44 + 0.92));
        const rawLineHintDur = Number.isFinite(Number(line.endTimeSec)) && Number(line.endTimeSec) > rawStartSec + 0.35
          ? Math.min(11.0, Number(line.endTimeSec) - rawStartSec)
          : naturalMaxDur;

        let vocalStartSec = rawStartSec;
        let vocalEndSec = Math.min(maxWindowEndSec, rawStartSec + Math.max(naturalMaxDur, rawLineHintDur));

        const lineWordAnchors = Array.isArray(line._wordAnchors) ? line._wordAnchors : null;
        const word0Anchor = lineWordAnchors
          ? lineWordAnchors.find((a) => a && a.wordIdx === 0 && a.strength >= 0.85 && Number.isFinite(a.startSec))
          : null;
        let lastWordAnchor = null;
        if (lineWordAnchors && lineWordAnchors.length > 0 && rawWords.length >= 2) {
          for (const a of lineWordAnchors) {
            if (!a || !Number.isFinite(a.endSec)) continue;
            if (a.wordIdx >= rawWords.length - 1 && a.strength >= 0.65) {
              if (!lastWordAnchor || a.strength > lastWordAnchor.strength) lastWordAnchor = a;
            }
          }
        }

        if (vocalProfile && vocalProfile.vocEnergyDb) {
          const fHz = vocalProfile.frameHz || 100;
          const vDb = vocalProfile.vocEnergyDb;
          const vFormOnset = vocalProfile.vocalFormantFlux;
          const vHarmLine = vocalProfile.vocalHarmonicDb;
          const th = vocalProfile.thVoc - 1.5;
          const startCenterSec = word0Anchor ? Math.max(prevLineEndSec, word0Anchor.startSec) : rawStartSec;
          const fRaw = Math.max(0, Math.min(vDb.length - 1, Math.round(startCenterSec * fHz)));
          const vadAtRaw = this._sampleVadAtFrame(vocalProfile, fRaw, fHz);
          const harmAtRaw = (vHarmLine && fRaw < vHarmLine.length) ? vHarmLine[fRaw] : vDb[fRaw];
          const risingSoon = (vDb[Math.min(vDb.length - 1, fRaw + 6)] - vDb[fRaw]) >= 4.2;
          const alreadyVoicedAtRaw = !risingSoon && (
            (vadAtRaw >= 0)
              ? (vadAtRaw >= 0.56 && vDb[fRaw] >= th + 0.4 && harmAtRaw >= th - 2.2)
              : (vDb[fRaw] >= th + 3.2 && harmAtRaw >= th - 1.5)
          );

          const gapBeforeLine = Math.max(0, startCenterSec - prevLineEndSec);
          const isPostPauseUnvoiced = !alreadyVoicedAtRaw && gapBeforeLine >= 0.40;
          const backMaxSec = word0Anchor ? 0.14 : (alreadyVoicedAtRaw ? 0.16 : (isPostPauseUnvoiced ? 0.38 : 0.22));
          const fwdMaxSec = word0Anchor ? 0.14 : (alreadyVoicedAtRaw ? 0.15 : (isPostPauseUnvoiced ? 0.62 : 0.34));
          const searchMinSec = Math.max(0, prevLineEndSec, startCenterSec - backMaxSec);
          const searchMaxSec = Math.min(actualDurSec, nextAnchoredSec - 0.25, startCenterSec + fwdMaxSec);
          const fSearch0 = Math.max(0, Math.floor(searchMinSec * fHz));
          const fSearch1 = Math.min(vDb.length - 1, Math.ceil(Math.max(searchMinSec + 0.04, searchMaxSec) * fHz));

          let bestOnsetF = -1;
          let bestOnsetScore = -1e9;
          for (let f = fSearch0; f <= fSearch1; f++) {
            const eDb = vDb[f];
            if (eDb < th - 1.0) continue;
            const vv = this._sampleVadAtFrame(vocalProfile, f, fHz);
            if (!alreadyVoicedAtRaw && vv >= 0 && vv < 0.34) continue;
            const rawFl = vocalProfile.vowelFlux ? vocalProfile.vowelFlux[f] : 0;
            const flux = (vFormOnset && f < vFormOnset.length) ? (vFormOnset[f] * 0.68 + Math.min(6.0, rawFl) * 0.32) : rawFl;
            const attackRise = Math.max(0, eDb - vDb[Math.max(0, f - 5)]);
            const distFromCenter = Math.abs((f / fHz) - startCenterSec);
            const vadBonus = vv >= 0 ? (vv - 0.4) * 1.4 : 0;
            const score = alreadyVoicedAtRaw
              ? (flux * 1.45 + attackRise * 0.32 + vadBonus - distFromCenter * 10.5)
              : (flux * 1.25 + attackRise * 0.52 + vadBonus + ((fSearch1 - f) / Math.max(1, fSearch1 - fSearch0)) * 1.35 - distFromCenter * 3.6);
            if (score > bestOnsetScore) { bestOnsetScore = score; bestOnsetF = f; }
          }
          if (bestOnsetF !== -1) {
            const candidateStart = bestOnsetF / fHz;
            const deltaStart = candidateStart - startCenterSec;
            if (deltaStart >= -(backMaxSec + 0.01) && deltaStart <= (fwdMaxSec + 0.01)) {
              vocalStartSec = Math.max(prevLineEndSec, candidateStart - 0.01);
            }
          } else if (word0Anchor) {
            vocalStartSec = Math.max(prevLineEndSec, Math.min(maxWindowEndSec - 0.35, startCenterSec));
          }

          let hintEndSec = Math.min(maxWindowEndSec, vocalStartSec + Math.max(naturalMaxDur, rawLineHintDur));
          let effMaxEndSec = maxWindowEndSec;
          if (lastWordAnchor && lastWordAnchor.endSec > vocalStartSec + 0.35) {
            const anchorGuideEnd = Math.min(maxWindowEndSec, lastWordAnchor.endSec + 0.22);
            hintEndSec = Math.max(vocalStartSec + 0.42, anchorGuideEnd);
            effMaxEndSec = Math.min(maxWindowEndSec, Math.max(anchorGuideEnd + 1.35, vocalStartSec + naturalMaxDur));
          }
          vocalEndSec = this._findPhraseVocalEndSec(vocalProfile, vocalStartSec, hintEndSec, effMaxEndSec, Math.max(naturalMaxDur, rawLineHintDur * 0.94), estSylCount);
          if (lastWordAnchor && lastWordAnchor.endSec > vocalStartSec + 0.35 && vocalEndSec < lastWordAnchor.endSec - 0.14) {
            vocalEndSec = Math.min(effMaxEndSec, lastWordAnchor.endSec + 0.06);
          }
        }

        const spanMs = Math.max(420, Math.round((vocalEndSec - vocalStartSec) * 1000));
        const tokens = (this.karaokeService && typeof this.karaokeService.tokenizePhraseIntoNaturalSyllables === 'function')
          ? this.karaokeService.tokenizePhraseIntoNaturalSyllables(cleanText, spanMs, langHint)
          : rawWords.map((w, idx) => ({ text: w, displayText: w + ' ', wordIdx: idx, isWordStart: true, isWordEnd: true, isStressed: true, isPhraseCadenceStress: idx === rawWords.length - 1, hasPunct: /[,.;:?!…]/.test(w), minDurMs: 68, weight: 1.0 }));
        const K = tokens.length;
        if (K === 0) continue;

        const isFarLineDuringPreview = Boolean(
          fastFarLinesOnly &&
          (vocalEndSec < (prioritySec - 12) || vocalStartSec > (prioritySec + 55))
        );

        const syls = [];
        if (!isFarLineDuringPreview && vocalProfile && vocalProfile.vowelFlux && K >= 2) {
          const fHz = vocalProfile.frameHz || 100;
          const vDb = vocalProfile.vocEnergyDb;
          const vFlux = vocalProfile.vowelFlux;
          const vFormFlux = vocalProfile.vocalFormantFlux;
          const vHarm = vocalProfile.vocalHarmonicDb;
          const hasFormant = Boolean(vFormFlux && vFormFlux.length >= vFlux.length);
          const thVoc = Number.isFinite(vocalProfile.thVoc) ? vocalProfile.thVoc : -32;
          const f0 = Math.max(0, Math.floor(vocalStartSec * fHz));
          const f1 = Math.min(vFlux.length - 1, Math.ceil(vocalEndSec * fHz));
          const M = f1 - f0 + 1;
          const minStepFrames = Math.max(Math.round(0.055 * fHz), Math.min(Math.round(0.095 * fHz), Math.floor(M / (K + 1.0))));
          const sinalefaMinFrames = Math.max(3, Math.round(0.045 * fHz));

          // Paso minimo fonetico por silaba adaptado a la velocidad real de la frase (evita apelotonamiento)
          const avgMsPerSyl = (M * 1000) / (fHz * Math.max(1, K));
          const speedScale = Math.max(0.62, Math.min(1.0, avgMsPerSyl / 135));
          const tokMinStepF = new Int32Array(K);
          for (let k = 0; k < K; k++) {
            if (tokens[k].isSinalefaJoin) {
              tokMinStepF[k] = sinalefaMinFrames;
            } else {
              const rawMinF = Math.round(((Number(tokens[k].minDurMs) || 68) * speedScale / 1000) * fHz);
              tokMinStepF[k] = Math.max(sinalefaMinFrames, Math.min(minStepFrames + 2, Math.max(minStepFrames - 1, rawMinF)));
            }
          }

          if (M >= K * Math.min(minStepFrames, sinalefaMinFrames)) {
            const rawFormArr = new Float32Array(M);
            const rawVowArr = new Float32Array(M);
            const dipCueArr = new Float32Array(M);
            const fastEnv = new Float32Array(M);
            const slowEnv = new Float32Array(M);
            const consonantDipRise = new Float32Array(M);
            const isSustainPlateau = new Uint8Array(M);
            const prefSustain = new Int32Array(M + 1);
            const isSilentFrame = new Uint8Array(M);
            const prefSilent = new Int32Array(M + 1);
            const nAllF = vDb.length;
            let linePeakDb = thVoc;

            // 1) Envolvente rapida (30ms) y lenta (170ms) estilo Mermelstein (modulacion silabica 2-9 Hz)
            const fastHalf = Math.max(1, Math.round(0.015 * fHz));
            const slowHalf = Math.max(4, Math.round(0.085 * fHz));
            for (let m = 0; m < M; m++) {
              const fAbs = f0 + m;
              const eDb = vDb[fAbs];
              if (eDb > linePeakDb) linePeakDb = eDb;
              const rFl = vFlux[fAbs] || 0;
              const fFl = hasFormant ? (vFormFlux[fAbs] || 0) : rFl;
              rawVowArr[m] = rFl;
              rawFormArr[m] = fFl;
              const prevDip = Math.min(vDb[Math.max(0, fAbs - 4)], vDb[Math.max(0, fAbs - 3)], vDb[Math.max(0, fAbs - 2)]);
              const nextHi = Math.max(eDb, vDb[Math.min(nAllF - 1, fAbs + 1)], vDb[Math.min(nAllF - 1, fAbs + 2)]);
              dipCueArr[m] = Math.min(1.8, Math.max(0, nextHi - prevDip) / 4.5);

              let fSum = 0, fCnt = 0;
              for (let d = -fastHalf; d <= fastHalf; d++) {
                const idx = Math.max(0, Math.min(nAllF - 1, fAbs + d));
                fSum += vDb[idx];
                fCnt++;
              }
              fastEnv[m] = fSum / fCnt;

              let sSum = 0, sCnt = 0;
              for (let d = -slowHalf; d <= slowHalf; d += 2) {
                const idx = Math.max(0, Math.min(nAllF - 1, fAbs + d));
                sSum += vDb[idx];
                sCnt++;
              }
              slowEnv[m] = sSum / sCnt;
            }

            // 2) Detector de valle consonantico -> ataque vocalico (distingue silabas reales de melismas/vibrato)
            for (let m = 0; m < M; m++) {
              let preMin = fastEnv[m];
              const p0 = Math.max(0, m - 6);
              const p1 = Math.max(0, m - 1);
              for (let p = p0; p <= p1; p++) {
                if (fastEnv[p] < preMin) preMin = fastEnv[p];
              }
              let postPeak = fastEnv[m];
              const q1 = Math.min(M - 1, m + 4);
              for (let q = m; q <= q1; q++) {
                if (fastEnv[q] > postPeak) postPeak = fastEnv[q];
              }
              const dipDepth = Math.max(0, slowEnv[Math.max(0, m - 2)] - preMin);
              const riseFromDip = Math.max(0, postPeak - preMin);
              if (riseFromDip >= 1.8 && (dipDepth >= 0.75 || riseFromDip >= 3.2)) {
                consonantDipRise[m] = Math.min(2.0, (riseFromDip * 0.65 + dipDepth * 0.55) / 3.8);
              }
            }

            const sortedF = Float32Array.from(rawFormArr).sort();
            const sortedV = Float32Array.from(rawVowArr).sort();
            const p90Form = Math.max(0.8, sortedF[Math.floor(M * 0.90)] || 1.0);
            const p90Vow = Math.max(0.8, sortedV[Math.floor(M * 0.90)] || 1.0);
            const onsetCdf = new Float32Array(M + 1);
            const effFluxArr = new Float32Array(M);
            const lineVoiceFloorDb = Math.max(thVoc - 3.5, linePeakDb - 15.0);

            for (let m = 0; m < M; m++) {
              const fAbs = f0 + m;
              const eDb = vDb[fAbs];
              const vv = this._sampleVadAtFrame(vocalProfile, fAbs, fHz);
              const silent = (eDb < lineVoiceFloorDb - 1.5 || (vv >= 0 && vv < 0.22 && eDb < linePeakDb - 8.0)) ? 1 : 0;
              isSilentFrame[m] = silent;
              prefSilent[m + 1] = prefSilent[m] + silent;

              const voiced = !silent && eDb >= lineVoiceFloorDb;
              const normForm = Math.min(2.4, rawFormArr[m] / p90Form);
              const normVow = Math.min(2.4, rawVowArr[m] / p90Vow);
              const cDip = consonantDipRise[m];

              // Guardia anti-melisma / anti-vibrato: voz sostenida sin valle consonantico previo
              const isSteadyMelisma = Boolean(
                voiced &&
                cDip < 0.22 &&
                dipCueArr[m] < 0.28 &&
                Math.abs(fastEnv[m] - slowEnv[m]) < 1.35 &&
                fastEnv[m] >= lineVoiceFloorDb + 3.0
              );

              let plateau = 0;
              if (hasFormant) {
                const harmStable = !vHarm || (Math.abs(vHarm[fAbs] - vHarm[Math.max(0, fAbs - 5)]) < 3.4 && Math.abs(vHarm[fAbs] - vHarm[Math.min(nAllF - 1, fAbs + 5)]) < 3.4);
                plateau = (voiced && ((normForm < 0.42 && dipCueArr[m] < 0.35 && harmStable) || (isSteadyMelisma && normForm < 0.85))) ? 1 : 0;
              } else {
                const flatEnergy = Math.abs(eDb - vDb[Math.max(0, fAbs - 5)]) < 2.0 && Math.abs(eDb - vDb[Math.min(nAllF - 1, fAbs + 5)]) < 2.0;
                plateau = (voiced && ((normVow < 0.42 && flatEnergy) || (isSteadyMelisma && normVow < 0.80))) ? 1 : 0;
              }
              isSustainPlateau[m] = plateau;
              prefSustain[m + 1] = prefSustain[m] + plateau;

              const ePreR = vDb[Math.max(0, fAbs - 3)];
              const ePostR = vDb[Math.min(nAllF - 1, fAbs + 4)];
              const isReleaseDecay = (ePostR < ePreR - 2.2) && (ePostR < linePeakDb - 4.5);
              let rawEffFlux = hasFormant
                ? (normForm * 1.75 + normVow * 0.88 + dipCueArr[m] * 0.55 + cDip * 0.85)
                : (normVow * 1.95 + dipCueArr[m] * 0.72 + cDip * 0.90);
              if (isSteadyMelisma) rawEffFlux *= 0.52;
              const effFlux = isReleaseDecay ? (rawEffFlux * 0.35) : (silent ? (rawEffFlux * 0.25) : rawEffFlux);
              effFluxArr[m] = effFlux;
              onsetCdf[m + 1] = onsetCdf[m] + (silent ? 0.015 : (plateau ? 0.045 : (voiced ? (0.14 + effFlux * 1.15) : 0.035)));
            }

            const totalAct = onsetCdf[M] || 1;
            const prefPeakExcess = new Float32Array(M + 1);
            for (let m = 0; m < M; m++) {
              prefPeakExcess[m + 1] = prefPeakExcess[m] + ((!isSustainPlateau[m] && !isSilentFrame[m] && effFluxArr[m] > 1.80) ? (effFluxArr[m] - 1.80) : 0);
            }

            let effK = K;
            for (let k = 1; k < K; k++) { if (tokens[k].isSinalefaJoin) effK -= 0.72; }
            effK = Math.max(1.5, effK);
            const phraseDurSec = Math.max(0.35, (f1 - f0) / fHz);
            const minBodyM = Math.max(K * Math.min(minStepFrames, sinalefaMinFrames), Math.round(M * 0.22));
            let lastArticM = M - 1;
            for (let m = M - 14; m >= minBodyM; m--) {
              const fAbs = f0 + m;
              const ePre = vDb[Math.max(0, fAbs - 3)];
              const ePost = vDb[Math.min(nAllF - 1, fAbs + 4)];
              if (ePost >= ePre - 1.5 && ePost >= lineVoiceFloorDb + 1.5 && !isSustainPlateau[m] && !isSilentFrame[m] && effFluxArr[m] >= 1.75 && rawVowArr[m] >= p90Vow * 0.35 && vDb[fAbs] >= lineVoiceFloorDb + 2.5) {
                lastArticM = m;
                break;
              }
            }
            const audioTailSec = Math.max(0, (M - 1 - lastArticM) / fHz);
            const priorTailSec = Math.min(2.2, phraseDurSec * 0.52, Math.max(0, phraseDurSec - effK * 0.46) * 0.72);
            const reservedTailSec = audioTailSec >= 0.35
              ? Math.min(2.55, phraseDurSec * 0.62, Math.max(priorTailSec * 0.75, Math.min(audioTailSec, priorTailSec + 1.15)))
              : Math.min(priorTailSec, audioTailSec + 0.40);
            const bodyDurSec = Math.max(0.32, phraseDurSec - reservedTailSec);
            const bodyM = Math.max(K * Math.min(minStepFrames, sinalefaMinFrames), Math.min(M, Math.round(bodyDurSec * fHz)));
            const minLastF = Math.max(4, Math.min(minStepFrames, Math.round(0.08 * fHz)));

            const frameForCdfRangeFrac = (mStart, mEnd, frac) => {
              const sIdx = Math.max(0, Math.min(M - 1, mStart));
              const eIdx = Math.max(sIdx, Math.min(M - 1, mEnd));
              const baseAct = onsetCdf[sIdx];
              const rangeAct = Math.max(1e-4, onsetCdf[eIdx + 1] - baseAct);
              const target = baseAct + Math.max(0, Math.min(1, frac)) * rangeAct;
              let lo = sIdx, hi = eIdx;
              while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (onsetCdf[mid + 1] < target) lo = mid + 1;
                else hi = mid;
              }
              return f0 + lo;
            };

            // Mapear anclas internas de palabras de Whisper a los indices silabicos correspondientes
            const tokenAnchorFrames = new Float32Array(K).fill(-1);
            const tokenAnchorStrength = new Float32Array(K).fill(0);
            const validAnchorList = [];
            if (lineWordAnchors && lineWordAnchors.length > 0) {
              const wordStartTokMap = new Map();
              for (let k = 0; k < K; k++) {
                const wIdx = Number(tokens[k].wordIdx);
                if (Number.isFinite(wIdx) && tokens[k].isWordStart && !wordStartTokMap.has(wIdx)) {
                  wordStartTokMap.set(wIdx, k);
                }
              }
              const sortedRawAnchors = lineWordAnchors
                .filter((a) => a && Number.isFinite(a.wordIdx) && Number.isFinite(a.startSec))
                .sort((a, b) => a.wordIdx - b.wordIdx);
              let lastAncF = f0 - 8;
              let lastAncK = -1;
              for (const anc of sortedRawAnchors) {
                const tk = wordStartTokMap.get(anc.wordIdx);
                if (tk === undefined || tk <= lastAncK) continue;
                const af = Math.round(anc.startSec * fHz);
                const minNeededF = f0 + tk * sinalefaMinFrames;
                const maxAllowedF = f1 - (K - 1 - tk) * sinalefaMinFrames - minLastF;
                if (af < Math.max(f0 - 6, minNeededF - 12) || af > Math.min(f1 - minLastF, maxAllowedF + 12)) continue;
                const clampedAf = Math.max(f0, Math.min(f1 - minLastF, af));
                if (clampedAf < lastAncF + Math.max(3, (tk - lastAncK) * sinalefaMinFrames)) continue;
                tokenAnchorFrames[tk] = clampedAf;
                tokenAnchorStrength[tk] = Math.max(0.25, Math.min(1.0, Number(anc.strength) || 0.55));
                if (tk > 0) validAnchorList.push({ k: tk, f: clampedAf, strength: tokenAnchorStrength[tk] });
                lastAncF = clampedAf;
                lastAncK = tk;
              }
            }

            const totalW = tokens.reduce((acc, t) => acc + (Number(t.weight) || 1.0), 0) || K;
            const prefixW = Math.max(0.5, totalW - (Number(tokens[K - 1].weight) || 1.0));
            const cdfBlend = Math.max(0.28, Math.min(0.76, (bodyDurSec / Math.max(1, effK) - 0.16) * 1.40));
            const idealFrames = new Array(K);
            const naturalLastOnsetM = audioTailSec >= 0.35
              ? Math.max(minBodyM, Math.min(M - 1 - minLastF, bodyM))
              : Math.max(minBodyM, Math.min(M - 1 - minLastF, Math.round(M - Math.max(minLastF, ((Number(tokens[K - 1].weight) || 1.0) / totalW) * M * 0.85))));

            if (validAnchorList.length > 0) {
              // Prior por tramos entre anclas de palabra verificadas hasta el ataque real de la ultima silaba (K - 1)
              const knots = [{ k: 0, m: 0 }];
              for (const va of validAnchorList) {
                knots.push({ k: va.k, m: Math.max(0, Math.min(M - 1 - minLastF, va.f - f0)) });
              }
              const lastKnot = knots[knots.length - 1];
              if (lastKnot.k < K - 1) {
                const minNeededEndM = lastKnot.m + Math.max(minStepFrames, (K - 1 - lastKnot.k) * sinalefaMinFrames);
                const endOnsetM = Math.max(minNeededEndM, Math.min(M - 1 - minLastF, naturalLastOnsetM));
                knots.push({ k: K - 1, m: Math.min(M - 1 - minLastF, endOnsetM) });
              }

              for (let seg = 0; seg < knots.length - 1; seg++) {
                const kA = knots[seg].k;
                const kB = knots[seg + 1].k;
                const mA = knots[seg].m;
                const mB = Math.max(mA + 1, knots[seg + 1].m);
                let segW = 0;
                for (let k = kA; k < kB; k++) segW += (Number(tokens[k].weight) || 1.0);
                segW = segW || Math.max(1, kB - kA);
                let accW = 0;
                for (let k = kA; k < kB; k++) {
                  if (k === kA) {
                    idealFrames[k] = f0 + mA;
                  } else {
                    const ratio = accW / segW;
                    const unifF = f0 + Math.round(mA + ratio * Math.max(1, mB - mA));
                    const cdfF = frameForCdfRangeFrac(mA, mB, ratio);
                    idealFrames[k] = Math.round((1 - cdfBlend) * unifF + cdfBlend * cdfF);
                  }
                  accW += (Number(tokens[k].weight) || 1.0);
                }
              }
              idealFrames[K - 1] = f0 + knots[knots.length - 1].m;
            } else {
              let cumW = 0;
              for (let k = 0; k < K; k++) {
                if (k === 0) {
                  idealFrames[k] = f0;
                } else if (k === K - 1) {
                  idealFrames[k] = f0 + naturalLastOnsetM;
                } else {
                  const ratio = Math.min(1, cumW / prefixW);
                  const unifF = f0 + Math.round(ratio * Math.max(1, naturalLastOnsetM));
                  idealFrames[k] = Math.round((1 - cdfBlend) * unifF + cdfBlend * frameForCdfRangeFrac(0, Math.max(0, naturalLastOnsetM), ratio));
                }
                cumW += (Number(tokens[k].weight) || 1.0);
              }
            }
            for (let k = 1; k < K; k++) {
              const reqStep = tokMinStepF[k];
              if (idealFrames[k] < idealFrames[k - 1] + reqStep) idealFrames[k] = idealFrames[k - 1] + reqStep;
            }

            const stride = M > 260 ? 2 : 1;
            const Ms = Math.ceil(M / stride);
            const sinalefaStepS = Math.max(1, Math.floor(sinalefaMinFrames / stride));
            const dp = new Float32Array(K * Ms).fill(-1e9);
            const back = new Int32Array(K * Ms).fill(-1);

            for (let ms = 0; ms < Ms; ms++) {
              const m = Math.min(M - 1, ms * stride);
              const fAbs = f0 + m;
              const dev = Math.abs(fAbs - idealFrames[0]) / Math.max(5, bodyM * 0.12);
              if (dev <= 1.25) {
                dp[ms] = effFluxArr[m] * 1.25 + (vDb[fAbs] - lineVoiceFloorDb) * 0.08 - dev * dev * 4.5 - (isSilentFrame[m] ? 2.40 : 0);
              }
            }

            const maxSustainSpanS = Math.ceil(Math.round(3.4 * fHz) / stride);
            const maxUnstressedSpanS = Math.ceil(Math.round(1.35 * fHz) / stride);
            for (let k = 1; k < K; k++) {
              const reqStepF = tokMinStepF[k];
              const reqStepS = Math.max(1, Math.floor(reqStepF / stride));
              const expGapS = Math.max(reqStepS, Math.max(reqStepF, idealFrames[k] - idealFrames[k - 1]) / stride);
              const prevTok = tokens[k - 1];
              const curTok = tokens[k];
              const isPrevSustainCand = Boolean(prevTok.isStressed || prevTok.isPhraseCadenceStress || prevTok.hasPunct);
              const maxGapS = Math.min(Ms - 1, Math.max(Math.round(expGapS * 3.0), (isPrevSustainCand || prevTok.isWordEnd) ? maxSustainSpanS : maxUnstressedSpanS));
              const devScale = Math.max(12, bodyM * 0.44);
              const hasWordAnc = tokenAnchorFrames[k] >= 0;
              const ancFrame = tokenAnchorFrames[k];
              const ancStr = tokenAnchorStrength[k];

              const msLo = Math.max(1, k * sinalefaStepS);
              const msHi = Ms - (K - 1 - k) * sinalefaStepS;
              for (let ms = msLo; ms < msHi; ms++) {
                const m = Math.min(M - 1, ms * stride);
                const fAbs = f0 + m;
                const globalDev = Math.abs(fAbs - idealFrames[k]) / devScale;
                if (globalDev > 2.85 && !hasWordAnc) continue;

                let anchorTerm = 0;
                if (hasWordAnc) {
                  const aScale = ancStr >= 0.85 ? 14 : 26;
                  const aDev = Math.abs(fAbs - ancFrame) / aScale;
                  anchorTerm = -Math.min(5.5, aDev * aDev * (ancStr >= 0.85 ? 1.85 : 0.72));
                }

                let postPauseBonus = 0;
                if (curTok.isWordStart && !isSilentFrame[m] && m >= 14) {
                  const prevSilCount = prefSilent[m] - prefSilent[Math.max(0, m - 28)];
                  if (prevSilCount >= 12) postPauseBonus = prevTok.hasPunct ? 2.05 : 1.55;
                }

                const emission = effFluxArr[m] * 1.48
                  + (vDb[fAbs] - lineVoiceFloorDb) * 0.06
                  - globalDev * globalDev * (hasWordAnc ? 0.65 : 1.05)
                  + anchorTerm
                  + postPauseBonus
                  - (isSustainPlateau[m] ? 2.15 : 0)
                  - (isSilentFrame[m] ? 2.60 : 0);

                const prevMin = Math.max((k - 1) * sinalefaStepS, ms - maxGapS);
                const prevMax = ms - reqStepS;
                let bestPrevScore = -1e9;
                let bestPrevMs = -1;
                for (let pms = prevMin; pms <= prevMax; pms++) {
                  const prevVal = dp[(k - 1) * Ms + pms];
                  if (prevVal <= -1e8) continue;
                  const gapS = ms - pms;
                  const gapSec = (gapS * stride) / fHz;
                  const gapDiff = (gapS - expGapS) / Math.max(3, expGapS * 0.65);
                  let transPen = gapDiff * gapDiff * 1.25;
                  let sustainFrac = 0;
                  let silentFrac = 0;
                  if (gapS > expGapS * 1.12) {
                    const pm = Math.min(M - 1, pms * stride);
                    const innerLen = Math.max(1, (m - 2) - (pm + 2));
                    if (m - 2 > pm + 2) {
                      sustainFrac = (prefSustain[m - 2] - prefSustain[pm + 2]) / innerLen;
                      silentFrac = (prefSilent[m - 2] - prefSilent[pm + 2]) / innerLen;
                    }
                    if (sustainFrac >= 0.38) {
                      transPen *= Math.max(isPrevSustainCand ? 0.12 : 0.25, 1.0 - sustainFrac * 0.88);
                    }
                    if ((prevTok.isWordEnd || prevTok.hasPunct) && silentFrac >= 0.26) {
                      transPen *= Math.max(prevTok.hasPunct ? 0.14 : 0.24, 1.0 - silentFrac * 0.85);
                    }
                  }
                  if (prevTok.isSinalefaJoin && !isPrevSustainCand && gapSec > 0.24) {
                    const overSin = (gapSec - 0.22) / 0.15;
                    transPen += Math.min(6.0, overSin * overSin * 1.45);
                  } else if (!isPrevSustainCand && !prevTok.isWordEnd && gapSec > 0.44 && sustainFrac < 0.58) {
                    const over = (gapSec - 0.38) / 0.24;
                    transPen += Math.min(5.0, over * over * 1.05);
                  }
                  const cand = prevVal - transPen;
                  if (cand > bestPrevScore) { bestPrevScore = cand; bestPrevMs = pms; }
                }
                if (bestPrevMs !== -1) {
                  dp[k * Ms + ms] = bestPrevScore + emission;
                  back[k * Ms + ms] = bestPrevMs;
                }
              }
            }

            const expLastMinSec = Math.max(0.14, (tokens[K - 1].weight / totalW) * bodyDurSec * 0.75);
            let bestEndMs = -1;
            let bestEndVal = -1e9;
            for (let ms = (K - 1) * sinalefaStepS; ms < Ms; ms++) {
              const baseV = dp[(K - 1) * Ms + ms];
              if (baseV <= -1e8) continue;
              const mStart = Math.min(M - 1, ms * stride);
              const tailF = (M - 1) - mStart;
              if (tailF < minLastF) continue;
              const tailSec = tailF / fHz;
              let tailPen = 0;
              if (tailSec < expLastMinSec) {
                const shortR = (expLastMinSec - tailSec) / Math.max(0.06, expLastMinSec);
                tailPen += shortR * shortR * 2.2;
              } else if (tailSec > 0.38) {
                const pLo = Math.min(M - 1, mStart + 14);
                const pHi = Math.max(pLo, M - 12);
                const innerLen = Math.max(1, pHi - pLo);
                const sustainFrac = (prefSustain[pHi] - prefSustain[pLo]) / innerLen;
                const innerPeakAvg = (prefPeakExcess[pHi] - prefPeakExcess[pLo]) / innerLen;
                if (sustainFrac < 0.36 && innerPeakAvg > 0.14) tailPen += Math.min(4.2, innerPeakAvg * tailSec * 2.4);
                else tailPen += Math.min(0.65, Math.max(0, tailSec - 1.6) * 0.16);
              }
              const score = baseV - tailPen;
              if (score > bestEndVal) { bestEndVal = score; bestEndMs = ms; }
            }

            if (bestEndMs !== -1 && bestEndVal > -1e7) {
              const chosenFrames = new Array(K);
              let curMs = bestEndMs;
              for (let k = K - 1; k >= 0; k--) {
                chosenFrames[k] = f0 + Math.min(M - 1, curMs * stride);
                curMs = back[k * Ms + curMs];
              }
              if (stride > 1) {
                for (let k = 1; k < K; k++) {
                  const reqStepF = tokMinStepF[k];
                  const nextReqStepF = (k + 1 < K) ? tokMinStepF[k + 1] : minLastF;
                  const loF = Math.max(chosenFrames[k - 1] + reqStepF, chosenFrames[k] - 3);
                  const hiF = Math.min((k + 1 < K ? chosenFrames[k + 1] - nextReqStepF : f1 - minLastF), chosenFrames[k] + 3);
                  let bF = chosenFrames[k];
                  let bSc = -1e9;
                  for (let f = loF; f <= hiF; f++) {
                    const mIdx = Math.max(0, Math.min(M - 1, f - f0));
                    const sc = effFluxArr[mIdx] * 1.5 - (isSustainPlateau[mIdx] ? 2.0 : 0) - (isSilentFrame[mIdx] ? 2.4 : 0);
                    if (sc > bSc) { bSc = sc; bF = f; }
                  }
                  chosenFrames[k] = bF;
                }
              }

              // Retroceso perceptual al flanco de subida (10-35 ms): corrige el retardo del pico vocalico
              // para que el iluminado arranque exactamente en el ataque consonante-vocal percibido.
              for (let k = 0; k < K; k++) {
                const mCur = Math.max(0, Math.min(M - 1, chosenFrames[k] - f0));
                const minBackF = (k === 0) ? f0 : (chosenFrames[k - 1] + tokMinStepF[k]);
                const maxBackSteps = Math.min(3, chosenFrames[k] - minBackF);
                if (maxBackSteps >= 1) {
                  let localPeak = fastEnv[mCur];
                  for (let q = mCur; q <= Math.min(M - 1, mCur + 3); q++) {
                    if (fastEnv[q] > localPeak) localPeak = fastEnv[q];
                  }
                  let localValley = fastEnv[mCur];
                  for (let p = Math.max(0, mCur - 5); p < mCur; p++) {
                    if (fastEnv[p] < localValley) localValley = fastEnv[p];
                  }
                  const attackSpan = localPeak - localValley;
                  if (attackSpan >= 2.2) {
                    const targetDb = localValley + attackSpan * 0.35;
                    let edgeM = mCur;
                    for (let step = 1; step <= maxBackSteps; step++) {
                      const candM = mCur - step;
                      if (candM >= 0 && fastEnv[candM] >= targetDb && !isSilentFrame[candM]) {
                        edgeM = candM;
                      } else {
                        break;
                      }
                    }
                    chosenFrames[k] = f0 + edgeM;
                  }
                }
              }

              const breathFloorDb = Math.max(thVoc - 2.0, linePeakDb - 11.5);
              const minBreathF = Math.round(0.14 * fHz);
              for (let k = 0; k < K; k++) {
                const sSec = chosenFrames[k] / fHz;
                const nextSec = (k + 1 < K) ? (chosenFrames[k + 1] / fHz) : vocalEndSec;
                let eSec = (k + 1 < K) ? Math.max(sSec + 0.06, Math.min(vocalEndSec, nextSec - 0.010)) : Math.max(sSec + 0.08, vocalEndSec);
                if (k + 1 < K && tokens[k].isWordEnd && (eSec - sSec) >= 0.36) {
                  const fStopScan = chosenFrames[k] + Math.max(minStepFrames, Math.round(0.13 * fHz));
                  let unvoicedTail = 0;
                  for (let f = chosenFrames[k + 1] - 2; f >= fStopScan; f--) {
                    const vv = this._sampleVadAtFrame(vocalProfile, f, fHz);
                    const vadSilent = vv >= 0 && vv < 0.25;
                    if (vDb[f] < breathFloorDb || (vadSilent && vDb[f] < linePeakDb - 8.5)) unvoicedTail++;
                    else break;
                  }
                  if (unvoicedTail >= minBreathF) {
                    const trimmedEnd = (chosenFrames[k + 1] - unvoicedTail + 2) / fHz;
                    if (trimmedEnd >= sSec + 0.13 && trimmedEnd < eSec - 0.09) eSec = trimmedEnd;
                  }
                }
                syls.push({
                  text: String(tokens[k].text || tokens[k].displayText || '').trim(),
                  displayText: tokens[k].displayText || (tokens[k].text + (tokens[k].isWordEnd ? ' ' : '')),
                  startSec: +sSec.toFixed(3),
                  endSec: +eSec.toFixed(3)
                });
              }
            }
          }
        }

        if (syls.length === 0) {
          const totalW = tokens.reduce((acc, t) => acc + (Number(t.weight) || 1.0), 0) || K;
          const spanSec = Math.max(0.40, vocalEndSec - vocalStartSec);
          let cursor = vocalStartSec;
          for (let k = 0; k < K; k++) {
            const dSec = Math.max(0.085, spanSec * ((Number(tokens[k].weight) || 1.0) / totalW));
            const sSec = cursor;
            const eSec = (k === K - 1) ? vocalEndSec : Math.min(vocalEndSec, sSec + dSec - 0.010);
            syls.push({
              text: String(tokens[k].text || tokens[k].displayText || '').trim(),
              displayText: tokens[k].displayText || (tokens[k].text + (tokens[k].isWordEnd ? ' ' : '')),
              startSec: +sSec.toFixed(3),
              endSec: +Math.max(sSec + 0.075, eSec).toFixed(3)
            });
            cursor += dSec;
          }
        }

        if (syls.length > 0) syls[syls.length - 1].displayText = String(syls[syls.length - 1].displayText || '').trimEnd();
        prevLineEndSec = Math.min(nextAnchoredSec - 0.02, syls[syls.length - 1].endSec + 0.02);
        outLines.push({
          ...line,
          _origTimeSec: origTimeSec,
          text: cleanText,
          timeSec: syls[0].startSec,
          endTimeSec: syls[syls.length - 1].endSec,
          words: syls.map(s => ({ timeSec: s.startSec, endSec: s.endSec, text: s.displayText })),
          acousticSyllables: syls.map(s => ({ time: Math.round(s.startSec * 1000), dur: Math.max(60, Math.round((s.endSec - s.startSec) * 1000)), text: s.displayText })),
          hasNativeWordTiming: syls.length >= 2,
          _hasAcousticGeneratedWords: false,
          _hasFullFormantSyllables: hasFullFormant,
          _voiceSynced: true
        });
      }

      return outLines;
    }

    /**
     * Punto de entrada principal para Karaoke:
     * analiza el audio real completo mediante Whisper ONNX (timestamps palabra a palabra DTW)
     * + STFT formantes vocales Mid/Side a 100 Hz (10 ms) en todas las ventanas vocales de la canción.
     */
    async alignOrTranscribeForKaraoke(track, key, audioBlob = null, referenceLines = [], actualDurHint = 0) {
      if (!track || !key) return null;
      const incomingHasBlob = Boolean(audioBlob instanceof Blob && audioBlob.size >= 40000);
      if (this.isActiveFor(key)) {
        if (!incomingHasBlob || this._activeWhisperHasBlob) {
          if (this._activeWhisperPromise) return await this._activeWhisperPromise;
          if (this._pendingPromise && this._pendingKey === key) return await this._pendingPromise;
        } else {
          // Llegó el audio PCM local mientras solo había respaldo de servidor: priorizar el audio local exacto
          this._whisperJobToken++;
          this._cancelWhisperWorkerTasks();
        }
      }
      if (this.karaokeService && this.karaokeService.isVoiceVerifiedFor(key, actualDurHint)) {
        return this.karaokeService.cache.get(key) || null;
      }

      const cleanRef = Array.isArray(referenceLines)
        ? referenceLines.filter(l => l && !l._isFallbackPlaceholder && String(l.text || '').trim().length > 0)
        : [];
      const hasRef = cleanRef.length >= 2;
      const isPlain = hasRef && this._isUnalignedPlainLyrics(cleanRef);

      this._pendingKey = key;
      this._activeWhisperHasBlob = incomingHasBlob;
      const taskPromise = (async () => {
        try {
          if (incomingHasBlob) {
            if (this.karaokeService) {
              this.karaokeService.setVoiceSyncStatus(key, 'Analizando voz...', 'working');
            }
            const decoded = await this._decodeAudioBlobSinglePass(track, key, audioBlob);
            if (this.karaokeService && this.karaokeService.currentTrackKey && this.karaokeService.currentTrackKey !== key) return null;
            if (!decoded || !decoded.mono16k) return null;
            const durReal = decoded.actualDurSec || actualDurHint || 195;
            if (this.karaokeService && this.karaokeService.isVoiceVerifiedFor(key, durReal)) {
              return this.karaokeService.cache.get(key) || null;
            }
            return await this._transcribeTrackAudioWithWhisper(
              track,
              key,
              decoded.mono16k,
              decoded.vocalProfile,
              hasRef ? cleanRef : [],
              { actualDurSec: durReal, isPlainUnaligned: isPlain }
            );
          }

          return await this._transcribeTrackAudioWithWhisper(
            track,
            key,
            null,
            null,
            hasRef ? cleanRef : [],
            { actualDurSec: actualDurHint || 195, isPlainUnaligned: isPlain }
          );
        } catch (_) {
          return null;
        } finally {
          if (this._pendingKey === key) this._pendingKey = '';
          if (this._pendingPromise === taskPromise) this._pendingPromise = null;
        }
      })();

      this._pendingPromise = taskPromise;
      return await taskPromise;
    }

    async _transcribeTrackAudioWithWhisper(track, key, mono16k, vocalProfile, referenceLines = [], opts = {}) {
      if (!track || !key) return null;
      const hasLocalPcm = Boolean(mono16k instanceof Float32Array && mono16k.length >= 16000);
      if (this.isTranscribing && this._activeWhisperTrackKey === key && this._activeWhisperPromise && (!hasLocalPcm || this._activeWhisperHasBlob)) {
        return await this._activeWhisperPromise;
      }
      if (this.isTranscribing && this._activeWhisperTrackKey) {
        this._cancelWhisperWorkerTasks();
      }

      const jobToken = ++this._whisperJobToken;
      this._activeWhisperTrackKey = key;
      this._activeWhisperHasBlob = hasLocalPcm;
      this.isTranscribing = true;

      const runJob = (async () => {
        const isPlainUnaligned = Boolean(opts.isPlainUnaligned) || this._isUnalignedPlainLyrics(referenceLines);
        const hasReferenceLyrics = Array.isArray(referenceLines) && referenceLines.length >= 2;
        const rawRefLines = hasReferenceLyrics
          ? referenceLines.map(l => ({
              ...l,
              _rawLrcTimeSec: Number.isFinite(Number(l._rawLrcTimeSec))
                ? Number(l._rawLrcTimeSec)
                : (Number.isFinite(Number(l._origTimeSec)) ? Number(l._origTimeSec) : Math.max(0, Number(l.timeSec) || 0)),
              _rawLrcEndTimeSec: Number.isFinite(Number(l._rawLrcEndTimeSec))
                ? Number(l._rawLrcEndTimeSec)
                : (Number.isFinite(Number(l.endTimeSec)) ? Number(l.endTimeSec) : (Math.max(0, Number(l.timeSec) || 0) + 3.2))
            }))
          : [];

        let actualDurSec = Number(opts.actualDurSec) || 0;
        if (!actualDurSec && mono16k instanceof Float32Array) actualDurSec = mono16k.length / 16000;
        if (!actualDurSec) actualDurSec = this.audioEngine ? (this.audioEngine.getRealDurationSec(track) || 195) : 195;

        const isStillRelevant = () => {
          if (jobToken !== this._whisperJobToken) return false;
          if (this.karaokeService && this.karaokeService.currentTrackKey && this.karaokeService.currentTrackKey !== key) return false;
          return true;
        };

        const effVocalProfile = (vocalProfile && vocalProfile.vocEnergyDb)
          ? vocalProfile
          : (mono16k instanceof Float32Array ? this._extractFast100HzVocalProfileFromMono16k(mono16k) : null);

        let lockedOnce = false;
        let lastFinalLines = null;
        let lastAlignMeta = { shiftSec: 0, slope: 1.0, isPiecewise: false, matchedWords: 0, anchoredLines: 0 };

        const commitLiveLines = (linesOut, isComplete = false, meta = {}) => {
          if (!Array.isArray(linesOut) || linesOut.length === 0 || !isStillRelevant()) return;
          lockedOnce = true;
          lastFinalLines = linesOut;
          lastAlignMeta = {
            shiftSec: Number(meta.shiftSec) || 0,
            slope: Number(meta.slope) || 1.0,
            isPiecewise: Boolean(meta.isPiecewise),
            matchedWords: Number(meta.matchedWords) || 0,
            anchoredLines: Number(meta.anchoredLines) || linesOut.length
          };
          if (this.karaokeService) {
            this.karaokeService.applyVoiceAlignedLines(key, linesOut, {
              ...lastAlignMeta,
              track,
              audioDurSec: actualDurSec,
              isComplete,
              provider: hasReferenceLyrics ? 'whisper_voice_10ms' : 'whisper_transcribed_10ms'
            });
            if (isComplete) {
              this.karaokeService.saveVoiceAlignedToPersistentStore(track, linesOut, actualDurSec, {
                ...lastAlignMeta,
                isComplete: true,
                provider: hasReferenceLyrics ? 'whisper_voice_10ms' : 'whisper_transcribed_10ms'
              });
            }
          }
        };

        try {
          const languageHint = this._detectLanguageHintForTrack(track, rawRefLines);

          if (Array.isArray(this._whisperWorkers) && !this._whisperWorkerFailed) {
            for (const w of this._whisperWorkers) {
              if (w) { try { w.postMessage({ type: 'reset_cancel' }); } catch (_) {} }
            }
          }

          // RUTA A: Transcripción neural local (Web Workers Whisper ONNX + 100 Hz formantes) sobre el audio real completo
          if (mono16k instanceof Float32Array && mono16k.length >= 16000) {
            const prioritySec = this.audioEngine ? (this.audioEngine.getCurrentSongTimeSec() || 0) : 0;
            const isRefSyncMode = Boolean(hasReferenceLyrics && !isPlainUnaligned);
            const refStartSec = (isRefSyncMode && rawRefLines.length >= 2) ? Number(rawRefLines[0]._rawLrcTimeSec) : undefined;
            const refEndSec = (isRefSyncMode && rawRefLines.length >= 2) ? Number(rawRefLines[rawRefLines.length - 1]._rawLrcEndTimeSec) : undefined;

            // Pre-alineacion instantanea local (~20ms) sobre las lineas visibles del playhead
            // para entregar silabas acusticas 10ms desde el primer segundo mientras termina Oleada 1 de Whisper.
            if (isRefSyncMode && effVocalProfile && effVocalProfile.vocEnergyDb && rawRefLines.length >= 2 && this.karaokeService) {
              try {
                const fastPreviewLines = this._alignSyllablesWithVocalProfile(key, rawRefLines, effVocalProfile, actualDurSec, {
                  langHint: languageHint,
                  prioritySec,
                  fastFarLinesOnly: true
                });
                if (Array.isArray(fastPreviewLines) && fastPreviewLines.length >= 2 && isStillRelevant()) {
                  this.karaokeService.applyVoiceAlignedLines(key, fastPreviewLines, {
                    shiftSec: 0,
                    slope: 1.0,
                    isPiecewise: false,
                    matchedWords: 0,
                    anchoredLines: 0,
                    track,
                    audioDurSec: actualDurSec,
                    isComplete: false,
                    provider: 'dsp_preview_10ms'
                  });
                }
              } catch (_) {}
            }

            const windows = this._findActiveVocalWindowsForWhisper(effVocalProfile, actualDurSec, prioritySec, {
              forAlignment: hasReferenceLyrics,
              refStartSec,
              refEndSec
            });

            const poolWidth = Math.max(1, Math.min(3, this._whisperWorkerPoolSize || 1));
            const collectedWords = [];
            const coveredRanges = [];
            let completedWins = 0;

            const extractNormSlice = (aSec, bSec) => {
              const sSample = Math.max(0, Math.floor(aSec * 16000));
              const eSample = Math.min(mono16k.length, Math.ceil(bSec * 16000));
              const sliceLen = eSample - sSample;
              if (sliceLen < 8000) return null;
              const pcm = new Float32Array(sliceLen);
              let winSumSq = 0;
              for (let k = 0; k < sliceLen; k++) {
                const v = mono16k[sSample + k];
                pcm[k] = v;
                winSumSq += v * v;
              }
              const winRms = Math.sqrt(winSumSq / sliceLen);
              if (winRms > 1e-4) {
                const winGain = Math.min(6.0, 0.16 / winRms);
                for (let k = 0; k < sliceLen; k++) {
                  pcm[k] = Math.max(-0.98, Math.min(0.98, pcm[k] * winGain));
                }
              }
              return pcm;
            };

            const statusCb = (statusMsg) => {
              if (!isStillRelevant() || !this.karaokeService || !statusMsg) return;
              if (!lockedOnce && completedWins === 0) {
                this.karaokeService.setVoiceSyncStatus(key, statusMsg.slice(0, 28), 'working');
              }
            };

            const calcRangeMargin = (r, tSec) => Math.min(tSec - r.startSec, r.endSec - tSec);

            const mergeWindowWords = (res, winHint = null) => {
              if (!res) return false;
              const winStartRef = (Number.isFinite(Number(res.startSec)) && Number(res.startSec) >= 0)
                ? Number(res.startSec)
                : (winHint && Number.isFinite(Number(winHint.startSec)) ? Number(winHint.startSec) : -1);
              const winEndRef = (Number.isFinite(Number(res.endSec)) && Number(res.endSec) > winStartRef + 1.0)
                ? Number(res.endSec)
                : (winHint && Number.isFinite(Number(winHint.endSec)) && Number(winHint.endSec) > winStartRef + 1.0 ? Number(winHint.endSec) : -1);
              const hasValidRange = Boolean(winStartRef >= 0 && winEndRef > winStartRef + 2.0);
              const curRange = hasValidRange ? { startSec: winStartRef, endSec: winEndRef } : null;

              const isWordDtwResult = Boolean(res.tsMode === 'word' && !res.dtwCollapsed);
              const rawResWords = (
                !isWordDtwResult &&
                Array.isArray(res.rawChunks) &&
                res.rawChunks.length > 0 &&
                effVocalProfile &&
                effVocalProfile.vocEnergyDb
              )
                ? this._refineWhisperChunksWithVocalProfile(res.rawChunks, effVocalProfile, actualDurSec, winStartRef)
                : (Array.isArray(res.words) ? res.words : []);
              const useWords = rawResWords.length > 0 ? rawResWords : (Array.isArray(res.words) ? res.words : []);
              if (useWords.length === 0) return false;

              // Corte limpio en el punto medio del solape entre ventanas adyacentes:
              // cada timestamp se conserva únicamente desde la ventana donde queda más al interior,
              // evitando palabras duplicadas o partidas en los bordes de ventana.
              if (curRange) {
                for (let ci = collectedWords.length - 1; ci >= 0; ci--) {
                  const ew = collectedWords[ci];
                  if (ew.startSec >= curRange.startSec && ew.startSec <= curRange.endSec) {
                    const newMargin = calcRangeMargin(curRange, ew.startSec);
                    const oldMargin = Number.isFinite(ew.winMarginSec) ? ew.winMarginSec : 99;
                    if (oldMargin < newMargin - 0.12 || (isWordDtwResult && ew.fromSegmentMode)) {
                      collectedWords.splice(ci, 1);
                    }
                  }
                }
              }

              let addedCount = 0;
              for (const w of useWords) {
                const txt = String(w?.text || '').trim();
                if (!txt) continue;
                const sSec = Number(w.startSec);
                const eSec = Number(w.endSec);
                if (!Number.isFinite(sSec)) continue;

                const inMargin = curRange ? calcRangeMargin(curRange, sSec) : 99;
                if (curRange && coveredRanges.length > 0) {
                  let supersededByPreviousInterior = false;
                  for (let ri = 0; ri < coveredRanges.length; ri++) {
                    const prevR = coveredRanges[ri];
                    if (sSec >= prevR.startSec && sSec <= prevR.endSec) {
                      if (calcRangeMargin(prevR, sSec) > inMargin + 0.12) {
                        supersededByPreviousInterior = true;
                        break;
                      }
                    }
                  }
                  if (supersededByPreviousInterior) continue;
                }

                const dup = collectedWords.find(
                  (ew) => Math.abs(ew.startSec - sSec) < 0.34 && ew.text.toLowerCase() === txt.toLowerCase()
                );
                if (!dup) {
                  collectedWords.push({
                    text: txt,
                    startSec: sSec,
                    endSec: Number.isFinite(eSec) ? Math.max(sSec + 0.08, eSec) : +(sSec + 0.30).toFixed(3),
                    isWinStartEdge: Boolean(w.isWinStartEdge),
                    fromSegmentMode: !isWordDtwResult,
                    isSegStart: Boolean(w.isSegStart),
                    isSegEnd: Boolean(w.isSegEnd),
                    winMarginSec: inMargin
                  });
                  addedCount++;
                } else {
                  if (dup.isWinStartEdge && !w.isWinStartEdge) dup.isWinStartEdge = false;
                  if (inMargin > (Number.isFinite(dup.winMarginSec) ? dup.winMarginSec : -1) + 0.10 || (dup.fromSegmentMode && isWordDtwResult)) {
                    dup.startSec = sSec;
                    dup.endSec = Number.isFinite(eSec) ? Math.max(sSec + 0.08, eSec) : +(sSec + 0.30).toFixed(3);
                    dup.fromSegmentMode = !isWordDtwResult;
                    dup.isSegStart = Boolean(w.isSegStart);
                    dup.isSegEnd = Boolean(w.isSegEnd);
                    dup.winMarginSec = inMargin;
                  }
                }
              }
              if (curRange) coveredRanges.push(curRange);
              collectedWords.sort((a, b) => a.startSec - b.startSec);
              return addedCount > 0;
            };

            const evaluateAlignment = (isFinalPass) => {
              if (!isStillRelevant() || collectedWords.length === 0) return null;
              const liveSecNow = this.audioEngine ? (this.audioEngine.getCurrentSongTimeSec() || prioritySec) : prioritySec;
              const alignOpts = {
                langHint: languageHint,
                prioritySec: liveSecNow,
                fastFarLinesOnly: !isFinalPass
              };
              if (hasReferenceLyrics && isPlainUnaligned) {
                const alignedPlain = this._alignPlainLyricsWithWhisperAndIslands(key, rawRefLines, collectedWords, effVocalProfile, actualDurSec, alignOpts);
                if (alignedPlain.length >= 2) {
                  commitLiveLines(alignedPlain, isFinalPass, { matchedWords: collectedWords.length, anchoredLines: alignedPlain.length });
                  return { hasGlobalLock: true, lines: alignedPlain, matchedWords: collectedWords.length, anchoredLines: alignedPlain.length };
                }
                return null;
              } else if (hasReferenceLyrics) {
                const alignRes = this._alignReferenceLyricsToWhisperRealAudio(key, rawRefLines, collectedWords, effVocalProfile, actualDurSec, alignOpts);
                if (alignRes && alignRes.hasGlobalLock && Array.isArray(alignRes.lines) && alignRes.lines.length >= 2) {
                  commitLiveLines(alignRes.lines, isFinalPass, alignRes);
                }
                return alignRes;
              } else {
                const liveLines = this._buildLinesFromWhisperWordsAndDsp(collectedWords, effVocalProfile, actualDurSec, []);
                if (liveLines.length >= 1) {
                  commitLiveLines(liveLines, isFinalPass, { matchedWords: collectedWords.length, anchoredLines: liveLines.length });
                  return { hasGlobalLock: true, lines: liveLines, matchedWords: collectedWords.length, anchoredLines: liveLines.length };
                }
                return null;
              }
            };

            const runOneWindow = async (win, slotIdx) => {
              const slicePcm = extractNormSlice(win.startSec, win.endSec);
              if (!slicePcm) return null;

              let res = null;
              if (!this._whisperWorkerFailed) {
                // Modo segmento nativo rápido (true): 3x–5x más veloz sin DTW + refinado a 10 ms con STFT 100 Hz
                res = await this._transcribeWindowViaWorker(slicePcm, win.startSec, languageHint, statusCb, slotIdx, true);
              }
              if (!isStillRelevant()) return null;

              // Si el worker WASM/ONNX local falló, usar el respaldo de transcripción PCM del servidor
              if ((!res || !Array.isArray(res.words)) && this._whisperWorkerFailed) {
                res = await this._transcribeWindowViaServerPcm(slicePcm, win.startSec, languageHint, track);
                if (!isStillRelevant()) return null;
              }

              // Reintento desplazado +3.5s solo cuando una ventana muy vocal devolvió 0 palabras y aún es crítica
              const wordCnt = Array.isArray(res?.words) ? res.words.length : 0;
              if (wordCnt === 0 && (win.voicedFrames || 0) >= 240 && (!hasReferenceLyrics || (!lockedOnce && completedWins === 0)) && (win.startSec + 14.0) < actualDurSec) {
                const altStart = +(win.startSec + 3.5).toFixed(2);
                const altEnd = Math.min(actualDurSec, altStart + (win.endSec - win.startSec));
                const altPcm = extractNormSlice(altStart, altEnd);
                if (altPcm) {
                  const retryRes = !this._whisperWorkerFailed
                    ? await this._transcribeWindowViaWorker(altPcm, altStart, languageHint, statusCb, slotIdx, true)
                    : await this._transcribeWindowViaServerPcm(altPcm, altStart, languageHint, track);
                  if (!isStillRelevant()) return null;
                  if (retryRes && Array.isArray(retryRes.words) && retryRes.words.length > 0) res = retryRes;
                }
              }

              return res;
            };

            // Ejecutar ventanas vocales de 28s en oleadas paralelas (hasta 3 Workers en escritorio / 2 en móvil)
            // con convergencia adaptativa rápida en 2 niveles (~2–3.5s) cuando la letra LRC tiene offset uniforme.
            for (let wi = 0; wi < windows.length; wi += poolWidth) {
              if (!isStillRelevant()) break;
              const batch = windows.slice(wi, Math.min(windows.length, wi + poolWidth));
              if (this.karaokeService) {
                const progressLabel = lockedOnce
                  ? `Voz · Sílabas ${Math.min(windows.length, completedWins + 1)}/${windows.length}`
                  : `Analizando voz ${Math.min(windows.length, completedWins + 1)}/${windows.length}...`;
                this.karaokeService.setVoiceSyncStatus(key, progressLabel, 'working');
              }

              const results = await Promise.all(batch.map((win, bIdx) => runOneWindow(win, bIdx)));
              if (!isStillRelevant()) break;

              let addedAny = false;
              for (let rIdx = 0; rIdx < results.length; rIdx++) {
                completedWins++;
                if (mergeWindowWords(results[rIdx], batch[rIdx])) addedAny = true;
              }
              const isFinalWave = (wi + batch.length >= windows.length);
              let waveAlignRes = null;
              if (addedAny || isFinalWave) {
                waveAlignRes = evaluateAlignment(isFinalWave);
              }

              // Convergencia adaptativa en 2 niveles:
              // Nivel 1 (ultra rápido en oleada 1, ~2s): >= 2 cubetas separadas confirman exactamente el mismo offset (<= 0.42s).
              // Nivel 2 (estándar 3 ventanas): >= 3 cubetas repartidas confirman offset uniforme (<= 0.72s).
              // Al converger antes del final, ejecutamos la pasada completa Viterbi 10 ms sobre TODOS los versos antes de guardar.
              const canFastLockWave1 = Boolean(
                isRefSyncMode &&
                !isFinalWave &&
                waveAlignRes &&
                waveAlignRes.hasGlobalLock &&
                Array.isArray(waveAlignRes.lines) &&
                waveAlignRes.lines.length >= 2 &&
                completedWins >= Math.min(windows.length, 2) &&
                (waveAlignRes.bucketCount || 0) >= 2 &&
                (waveAlignRes.bucketSpanSec || 0) >= Math.min(44, actualDurSec * 0.28) &&
                !waveAlignRes.isPiecewise &&
                (waveAlignRes.bucketSpreadSec ?? 99) <= 0.42 &&
                (waveAlignRes.maxLinearResidSec ?? 99) <= 0.42 &&
                (waveAlignRes.matchedContentWords || 0) >= 7 &&
                (waveAlignRes.anchoredLines || 0) >= 3
              );
              const canStandardLock = Boolean(
                isRefSyncMode &&
                !isFinalWave &&
                waveAlignRes &&
                waveAlignRes.hasGlobalLock &&
                Array.isArray(waveAlignRes.lines) &&
                waveAlignRes.lines.length >= 2 &&
                completedWins >= Math.min(windows.length, 3) &&
                (waveAlignRes.bucketCount || 0) >= 3 &&
                (waveAlignRes.bucketSpanSec || 0) >= Math.min(52, actualDurSec * 0.32) &&
                !waveAlignRes.isPiecewise &&
                (waveAlignRes.bucketSpreadSec ?? 99) <= 0.72 &&
                (waveAlignRes.maxLinearResidSec ?? 99) <= 0.72 &&
                (waveAlignRes.matchedContentWords || 0) >= 8 &&
                (waveAlignRes.anchoredLines || 0) >= 4
              );
              if (canFastLockWave1 || canStandardLock) {
                evaluateAlignment(true);
                break;
              }
            }

            if (isStillRelevant() && this.karaokeService) {
              if (lockedOnce && Array.isArray(lastFinalLines) && lastFinalLines.length >= 2) {
                this.karaokeService.setVoiceSyncStatus(key, 'Voz · Sílabas 10ms', 'ready');
              } else {
                this.karaokeService.setVoiceSyncStatus(key, '', 'idle');
              }
            }
            return lastFinalLines;
          }

          // RUTA B: Sin blob local (p. ej. yt_bridge): respaldo de transcripción en servidor por videoId
          if (this.karaokeService) {
            this.karaokeService.setVoiceSyncStatus(key, 'Transcribiendo voz (servidor)...', 'working');
          }
          const srvData = await this._transcribeViaServerVideoId(track, languageHint);
          if (!isStillRelevant()) return null;
          if (srvData && Array.isArray(srvData.words) && srvData.words.length >= 3) {
            if (hasReferenceLyrics && isPlainUnaligned) {
              const alignedPlain = this._alignPlainLyricsWithWhisperAndIslands(key, rawRefLines, srvData.words, effVocalProfile, actualDurSec, { langHint: languageHint });
              if (alignedPlain.length >= 2) {
                commitLiveLines(alignedPlain, true, { matchedWords: srvData.words.length, anchoredLines: alignedPlain.length });
              }
            } else if (hasReferenceLyrics) {
              const alignRes = this._alignReferenceLyricsToWhisperRealAudio(key, rawRefLines, srvData.words, effVocalProfile, actualDurSec, { langHint: languageHint });
              if (alignRes && alignRes.hasGlobalLock && Array.isArray(alignRes.lines) && alignRes.lines.length >= 2) {
                commitLiveLines(alignRes.lines, true, alignRes);
              }
            } else {
              const built = this._buildLinesFromWhisperWordsAndDsp(srvData.words, effVocalProfile, actualDurSec, []);
              if (built.length >= 1) {
                commitLiveLines(built, true, { matchedWords: srvData.words.length, anchoredLines: built.length });
              }
            }
          } else if (srvData && typeof srvData.syncedLyrics === 'string' && srvData.syncedLyrics.includes('[') && this.karaokeService) {
            const parsedSrv = this.karaokeService.parseLrc(srvData.syncedLyrics, { track });
            if (parsedSrv.length >= 2) {
              commitLiveLines(parsedSrv, true, { matchedWords: parsedSrv.length * 4, anchoredLines: parsedSrv.length });
            }
          }

          if (isStillRelevant() && this.karaokeService) {
            if (lockedOnce && Array.isArray(lastFinalLines) && lastFinalLines.length >= 2) {
              this.karaokeService.setVoiceSyncStatus(key, 'Voz · Sílabas 10ms', 'ready');
            } else {
              this.karaokeService.setVoiceSyncStatus(key, '', 'idle');
            }
          }
          return lastFinalLines;
        } catch (_) {
          if (isStillRelevant() && this.karaokeService) {
            this.karaokeService.setVoiceSyncStatus(key, '', 'idle');
          }
          return lastFinalLines;
        } finally {
          if (this._whisperJobToken === jobToken) {
            this.isTranscribing = false;
            this._activeWhisperTrackKey = '';
            this._activeWhisperPromise = null;
          }
        }
      })();

      this._activeWhisperPromise = runJob;
      return await runJob;
    }
  }


  // =========================================================================
  // 4. DUAL-STREAM AUDIO ENGINE (BARRA COMPLETA DESDE SEGUNDO 0 + SINCRONIZACIÓN KARAOKE)
  // =========================================================================
  class DualStreamAudioEngine {
    constructor(graphService, dnaEngine, karaokeService) {
      this.graphService = graphService;
      this.dnaEngine = dnaEngine;
      this.karaokeService = karaokeService;

      this.previewAudio = new Audio();
      this.previewAudio.preload = 'auto';

      this.fullAudio = new Audio();
      this.fullAudio.preload = 'auto';

      this.activeSourceType = 'none'; // 'preview' | 'full' | 'yt_bridge'
      this.currentTrack = null;
      this.isPlayingFlag = false;
      this.isLoadingTrack = false;
      this.isCrossfading = false;
      this.fullTrackReady = false;
      this.fullTrackBlob = null;
      this.fullTrackObjectUrl = null;
      this._fullAudioIsLocalBlob = false;
      this._currentFullAudioTrackId = '';

      this._ytBridgeVideoId = '';
      this._ytBridgeStartWallMs = 0;
      this._ytBridgeBaseSec = 0;
      this._ytBridgePaused = true;
      this._ytApiPlayer = null;
      this._ytApiReady = false;
      this._ytPendingCue = null;

      this.previewBaseOffsetSec = 0;
      this._correlatedPreviewStartSec = null;
      this.pendingUserSeekSec = null;
      this._seekGuard = null; // { targetSec, untilMs }
      this._lastSeekWallMs = 0;
      this._lastGameplaySeekWallMs = 0;

      this.queue = [];
      this.queueIndex = -1;
      this.smartShuffleEnabled = false;
      this.wasPlayingBeforeGame = false;

      // Preferencias de reproductor estilo Spotify (persistentes)
      this.repeatMode = 'off'; // 'off' | 'all' | 'one'
      this.playbackRate = 1.0;
      this.crossfadeSec = 0;
      this.autoplayEnabled = true;
      this.eqEnabled = false;
      this.eqPreset = 'flat';
      this.eqBands = [0, 0, 0, 0, 0]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
      this._masterFxBus = null;
      this._crossfadeTriggeredReqId = -1;
      this._loadPlayerAudioPrefs();

      // Pre-fetch cache para las siguientes tarjetas del mazo (0ms swipe como TikTok)
      this.prewarmedPreviewMap = new Map();
      this.fullTrackInflightMap = new Map();

      this.listenTimerInterval = null;
      this.karaokeSyncInterval = null;
      this.listenedSecondsOnCurrent = 0;
      this._playRequestId = 0;
      this._audioSrcOp = 0;
      this._isAudioDucked = false;
      this._lastAndroidMediaPushMs = 0;
      this._lastAndroidMediaStateKey = '';

      this._bindAudioEvents();
      this._initMediaSession();
      this._initMiniPlayerSwipeDownGesture();
      this._initPersistentYtBridgePlayer();
    }

    _loadPlayerAudioPrefs() {
      try {
        const raw = localStorage.getItem('piano_community_audio_prefs_v1');
        if (!raw) return;
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (['off', 'all', 'one'].includes(p.repeatMode)) this.repeatMode = p.repeatMode;
          if (Number.isFinite(Number(p.playbackRate))) {
            this.playbackRate = Math.max(0.75, Math.min(1.5, Number(p.playbackRate)));
          }
          if (Number.isFinite(Number(p.crossfadeSec))) {
            this.crossfadeSec = Math.max(0, Math.min(8, Math.round(Number(p.crossfadeSec))));
          }
          if (typeof p.autoplayEnabled === 'boolean') this.autoplayEnabled = p.autoplayEnabled;
          if (typeof p.eqEnabled === 'boolean') this.eqEnabled = p.eqEnabled;
          if (typeof p.eqPreset === 'string') this.eqPreset = p.eqPreset;
          if (Array.isArray(p.eqBands) && p.eqBands.length === 5) {
            this.eqBands = p.eqBands.map(v => Math.max(-12, Math.min(12, Number(v) || 0)));
          }
        }
      } catch (_) {}
    }

    _savePlayerAudioPrefs() {
      try {
        localStorage.setItem('piano_community_audio_prefs_v1', JSON.stringify({
          repeatMode: this.repeatMode,
          playbackRate: this.playbackRate,
          crossfadeSec: this.crossfadeSec,
          autoplayEnabled: this.autoplayEnabled,
          eqEnabled: this.eqEnabled,
          eqPreset: this.eqPreset,
          eqBands: this.eqBands
        }));
      } catch (_) {}
    }

    _isAudioElSafeForWebAudioFx(audioEl) {
      if (!audioEl) return false;
      const src = String(audioEl.currentSrc || audioEl.src || '').trim();
      if (!src) return false;
      if (src.startsWith('blob:') || src.startsWith('data:')) return true;
      try {
        const parsed = new URL(src, window.location.href);
        return parsed.origin === window.location.origin;
      } catch (_) {
        return false;
      }
    }

    async ensureMasterFxBus(audioEl = this.fullAudio) {
      if (!audioEl) return null;
      if (this._masterFxBus && this._masterFxBus.audioEl === audioEl) {
        if (this._masterFxBus.ctx && this._masterFxBus.ctx.state === 'suspended') {
          await this._masterFxBus.ctx.resume().catch(() => {});
        }
        return this._masterFxBus;
      }
      if (!this._isAudioElSafeForWebAudioFx(audioEl)) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      try {
        const ctx = (typeof window.createSafeAudioContext === 'function')
          ? window.createSafeAudioContext({ latencyHint: 'playback' })
          : (() => {
              let c;
              try { c = new AudioCtx({ latencyHint: 'playback' }); } catch (_) { c = new AudioCtx(); }
              if (typeof window.registerAudioContext === 'function') window.registerAudioContext(c);
              return c;
            })();
        if (!ctx) return null;
        const srcNode = ctx.createMediaElementSource(audioEl);
        const freqs = [60, 230, 910, 3600, 14000];
        const eqFilters = freqs.map((freq, idx) => {
          const f = ctx.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : (idx === freqs.length - 1 ? 'highshelf' : 'peaking');
          f.frequency.value = freq;
          f.Q.value = idx === 0 || idx === freqs.length - 1 ? 0.8 : 1.05;
          f.gain.value = this.eqEnabled ? (Number(this.eqBands[idx]) || 0) : 0;
          return f;
        });

        let prevNode = srcNode;
        for (const f of eqFilters) {
          prevNode.connect(f);
          prevNode = f;
        }
        const postEqNode = prevNode;

        const dryGain = ctx.createGain();
        dryGain.gain.value = 1.0;
        const karGain = ctx.createGain();
        karGain.gain.value = 0.0;

        const lowPassBass = ctx.createBiquadFilter();
        lowPassBass.type = 'lowpass';
        lowPassBass.frequency.value = 175;
        const bassGain = ctx.createGain();
        bassGain.gain.value = 1.15;

        const splitter = ctx.createChannelSplitter(2);
        const merger = ctx.createChannelMerger(2);
        const invR = ctx.createGain();
        invR.gain.value = -0.82;
        const invL = ctx.createGain();
        invL.gain.value = -0.82;

        postEqNode.connect(dryGain);
        dryGain.connect(ctx.destination);

        postEqNode.connect(lowPassBass);
        lowPassBass.connect(bassGain);
        bassGain.connect(karGain);

        postEqNode.connect(splitter);
        splitter.connect(merger, 0, 0);
        splitter.connect(invR, 1);
        invR.connect(merger, 0, 0);
        splitter.connect(merger, 1, 1);
        splitter.connect(invL, 0);
        invL.connect(merger, 0, 1);

        merger.connect(karGain);
        karGain.connect(ctx.destination);

        this._masterFxBus = { audioEl, ctx, srcNode, eqFilters, postEqNode, dryGain, karGain };
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        return this._masterFxBus;
      } catch (_) {
        return null;
      }
    }

    async applyEqualizerSettings(opts = {}) {
      if (typeof opts.enabled === 'boolean') this.eqEnabled = opts.enabled;
      if (typeof opts.preset === 'string') this.eqPreset = opts.preset;
      if (Array.isArray(opts.bands) && opts.bands.length === 5) {
        this.eqBands = opts.bands.map(v => Math.max(-12, Math.min(12, Number(v) || 0)));
      }
      this._savePlayerAudioPrefs();

      const hasActiveEq = this.eqEnabled && this.eqBands.some(v => Math.abs(v) >= 0.25);
      if (this._masterFxBus && Array.isArray(this._masterFxBus.eqFilters)) {
        const now = this._masterFxBus.ctx ? this._masterFxBus.ctx.currentTime : 0;
        this._masterFxBus.eqFilters.forEach((filter, idx) => {
          const targetGain = this.eqEnabled ? (Number(this.eqBands[idx]) || 0) : 0;
          try {
            filter.gain.setTargetAtTime(targetGain, now, 0.04);
          } catch (_) {
            filter.gain.value = targetGain;
          }
        });
      } else if (hasActiveEq && this.activeSourceType === 'full') {
        if (this._isAudioElSafeForWebAudioFx(this.fullAudio)) {
          await this.ensureMasterFxBus(this.fullAudio);
        } else if (!this._fullAudioIsLocalBlob && this.currentTrack) {
          this._ensureFullBlobUpgradeAndSeek(this.currentTrack, this.getCurrentSongTimeSec(), this._playRequestId);
        }
      }
      if (window.SpotifySuite && typeof window.SpotifySuite.syncNowPlayingBadges === 'function') {
        window.SpotifySuite.syncNowPlayingBadges();
      }
    }

    setPlaybackRate(rate = 1.0) {
      const clamped = Math.max(0.75, Math.min(1.5, Number(rate) || 1.0));
      if (this.activeSourceType === 'yt_bridge' && !this._ytBridgePaused && this._ytBridgePlayerState === 1) {
        this._ytBridgeBaseSec = this.getCurrentSongTimeSec();
        this._ytBridgeStartWallMs = performance.now();
      }
      this.playbackRate = clamped;
      this._savePlayerAudioPrefs();
      this._applyPlaybackRateToChannels();
      if (window.SpotifySuite && typeof window.SpotifySuite.syncNowPlayingBadges === 'function') {
        window.SpotifySuite.syncNowPlayingBadges();
      }
    }

    _applyPlaybackRateToChannels() {
      const r = this.playbackRate || 1.0;
      for (const el of [this.fullAudio, this.previewAudio]) {
        if (!el) continue;
        try {
          el.preservesPitch = true;
          el.webkitPreservesPitch = true;
          el.playbackRate = r;
        } catch (_) {}
      }
      if (this.activeSourceType === 'yt_bridge') {
        this._sendYtBridgeCommand('setPlaybackRate', [r]);
      }
    }

    setCrossfadeSec(sec = 0) {
      this.crossfadeSec = Math.max(0, Math.min(8, Math.round(Number(sec) || 0)));
      this._savePlayerAudioPrefs();
      if (window.SpotifySuite && typeof window.SpotifySuite.syncNowPlayingBadges === 'function') {
        window.SpotifySuite.syncNowPlayingBadges();
      }
    }

    setAutoplayEnabled(enabled = true) {
      this.autoplayEnabled = Boolean(enabled);
      this._savePlayerAudioPrefs();
    }

    setRepeatMode(mode = 'off') {
      if (!['off', 'all', 'one'].includes(mode)) mode = 'off';
      this.repeatMode = mode;
      this._savePlayerAudioPrefs();
      this._syncRepeatButtonUI();
    }

    cycleRepeatMode() {
      const order = ['off', 'all', 'one'];
      const next = order[(order.indexOf(this.repeatMode) + 1) % order.length];
      this.setRepeatMode(next);
      return next;
    }

    _syncRepeatButtonUI() {
      const btn = document.getElementById('npRepeatBtn');
      const badge = document.getElementById('npRepeatOneBadge');
      if (btn) {
        btn.classList.toggle('active', this.repeatMode !== 'off');
        btn.title = this.repeatMode === 'one'
          ? 'Repetir esta canción'
          : (this.repeatMode === 'all' ? 'Repetir cola' : 'Repetición desactivada');
      }
      if (badge) {
        badge.classList.toggle('hidden', this.repeatMode !== 'one');
      }
    }

    _getMasterVolume() {
      // El volumen de la música ambiental del menú (beatstar_master_volume / beatstar_master_muted)
      // solo afecta a la música de fondo del menú y NUNCA debe bajar ni silenciar las canciones o previews.
      return this._isAudioDucked ? 0.25 : 0.92;
    }

    _applyDuckingState(ducked) {
      this._isAudioDucked = Boolean(ducked);
      const vol = this._getMasterVolume();
      try { if (this.fullAudio) this.fullAudio.volume = vol; } catch (_) {}
      try { if (this.previewAudio) this.previewAudio.volume = vol; } catch (_) {}
      if (this.activeSourceType === 'yt_bridge') {
        try { this._sendYtBridgeCommand('setVolume', [Math.round(vol * 100)]); } catch (_) {}
      }
    }

    _resumeMasterFxIfSuspended() {
      try {
        if (this._masterFxBus && this._masterFxBus.ctx && this._masterFxBus.ctx.state === 'suspended') {
          this._masterFxBus.ctx.resume().catch(() => {});
        }
      } catch (_) {}
    }

    _extractTrackYoutubeId(track) {
      if (!track || track._isPlaceholderVid) return '';
      const v0 = String(track.videoId || '').replace(/^magic_yt_|^yt_/, '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(v0)) {
        track.videoId = v0;
        return v0;
      }
      const id0 = String(track.id || '').replace(/^magic_yt_|^yt_/, '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(id0)) {
        track.videoId = id0;
        return id0;
      }
      const thumb = String(track.thumbnail || track.cover_url || track.artworkUrl600 || '');
      const m = thumb.match(/(?:\/vi\/|\/vi_webp\/)([A-Za-z0-9_-]{11})(?:\/|$)/);
      if (m && m[1]) {
        track.videoId = m[1];
        return m[1];
      }
      return '';
    }

    isPlaying() {
      return Boolean(
        this.isPlayingFlag &&
        ((this.activeSourceType === 'preview' && !this.previewAudio.paused) ||
         (this.activeSourceType === 'full' && !this.fullAudio.paused) ||
         (this.activeSourceType === 'yt_bridge' && !this._ytBridgePaused))
      );
    }

    getActiveAudioElement() {
      return this.activeSourceType === 'full' ? this.fullAudio : this.previewAudio;
    }

    _initPersistentYtBridgePlayer() {
      this._ytBridgePlayerState = -1;
      this._ytBridgeListenTimer = null;
      this._ytBridgeIframeRef = null;
      this._ytGameplayIframeReady = false;
      this._ytGameplayHasStartedPlaying = false;
      this._ytGameplayPendingVol = 90;
      if (this._ytMessageBound) return;
      this._ytMessageBound = true;
      window.addEventListener('message', (ev) => {
        if (!ev || typeof ev.data !== 'string') return;
        let ifr = this._ytBridgeIframeRef;
        if (!ifr || !ifr.isConnected) {
          ifr = document.getElementById('ytInstantAudioBridgeIframe');
          this._ytBridgeIframeRef = ifr;
        }
        if (!ifr || ev.source !== ifr.contentWindow) return;
        let msg = null;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (!msg) return;

        if (msg.event === 'onReady') {
          this._ytGameplayIframeReady = true;
          this._sendYtBridgeCommand('setPlaybackQuality', ['small']);
          if (this.activeSourceType === 'yt_bridge' && !this._ytBridgePaused) {
            this._sendYtBridgeCommand('unMute', []);
            this._sendYtBridgeCommand('setVolume', [Math.round(this._getMasterVolume() * 100)]);
            this._sendYtBridgeCommand('playVideo', []);
          } else if (this._ytGameplayActive) {
            if (!this._ytGameplayPaused) {
              this._sendYtBridgeCommand('unMute', []);
              this._sendYtBridgeCommand('setVolume', [this._ytGameplayPendingVol || 90]);
              if (this._ytGameplayRate && Math.abs(this._ytGameplayRate - 1.0) > 0.01) {
                this._sendYtBridgeCommand('setPlaybackRate', [this._ytGameplayRate]);
              }
              this._sendYtBridgeCommand('playVideo', []);
            } else {
              this._sendYtBridgeCommand('pauseVideo', []);
            }
          }
        } else if (msg.event === 'onStateChange' && typeof msg.info === 'number') {
          this._ytBridgePlayerState = msg.info;
          if (msg.info === 1) {
            const nowP = performance.now();
            this._ytBridgeStartWallMs = nowP;
            if (this._ytGameplayActive && !this._ytGameplayPaused) {
              this._ytGameplayHasStartedPlaying = true;
              this._ytGameplayStartWallMs = nowP;
              this._sendYtBridgeCommand('setPlaybackQuality', ['small']);
            }
          } else if (msg.info === 0 && this.activeSourceType === 'yt_bridge') {
            if (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2000) {
              this.nextTrack();
            }
          }
        } else if (msg.event === 'infoDelivery' && msg.info && typeof msg.info === 'object') {
          const info = msg.info;
          if (typeof info.playerState === 'number') {
            this._ytBridgePlayerState = info.playerState;
            if (info.playerState === 1 && this._ytGameplayActive && !this._ytGameplayPaused && !this._ytGameplayHasStartedPlaying) {
              this._ytGameplayHasStartedPlaying = true;
              this._ytGameplayStartWallMs = performance.now();
            }
            if (info.playerState === 0 && this.activeSourceType === 'yt_bridge') {
              if (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2000) {
                this.nextTrack();
              }
              return;
            }
          }
          if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime) && info.currentTime >= 0) {
            const nowP = performance.now();
            if (this.activeSourceType === 'yt_bridge') {
              const recentlySeeked = this._lastSeekWallMs && (nowP - this._lastSeekWallMs) < 1800;
              const isStaleTick = recentlySeeked && Math.abs(info.currentTime - (this._ytBridgeBaseSec || 0)) > 2.5;
              if (!isStaleTick) {
                this._ytBridgeBaseSec = info.currentTime;
                this._ytBridgeStartWallMs = nowP;
              }
            }
            if (this._ytGameplayActive && !this._ytGameplayPaused) {
              const recentlyGameplaySeeked = this._lastGameplaySeekWallMs && (nowP - this._lastGameplaySeekWallMs) < 1800;
              const isStaleGameplayTick = recentlyGameplaySeeked && Math.abs(info.currentTime - (this._ytGameplayBaseSec || 0)) > 2.5;
              if (!isStaleGameplayTick && (this._ytBridgePlayerState === 1 || info.currentTime > 0.04)) {
                this._ytGameplayHasStartedPlaying = true;
                this._ytGameplayBaseSec = info.currentTime;
                this._ytGameplayStartWallMs = nowP;
              }
            }
          }
          if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 35 && this.currentTrack && this.activeSourceType === 'yt_bridge') {
            const prevDur = Number(this.currentTrack.durationSec || 0);
            if (Math.abs(info.duration - prevDur) > 1.0) {
              this.currentTrack.durationSec = info.duration;
              this._updatePlayerProgressUI(this.getCurrentSongTimeSec(), info.duration);
              if (this.karaokeService) {
                this.karaokeService.recalibrateForActualAudio(this.currentTrack, info.duration).catch(() => {});
              }
            }
          }
        }
      });
    }

    _sendYtBridgeCommand(func, args = []) {
      try {
        let ifr = this._ytBridgeIframeRef;
        if (!ifr || !ifr.isConnected) {
          ifr = document.getElementById('ytInstantAudioBridgeIframe');
          this._ytBridgeIframeRef = ifr;
        }
        if (ifr && ifr.contentWindow) {
          ifr.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args, id: 'ytInstantAudioBridgeIframe', channel: 'widget' }), '*');
        }
      } catch (_) {}
    }

    _sendYtBridgeListeningHandshake() {
      try {
        let ifr = this._ytBridgeIframeRef;
        if (!ifr || !ifr.isConnected) {
          ifr = document.getElementById('ytInstantAudioBridgeIframe');
          this._ytBridgeIframeRef = ifr;
        }
        if (ifr && ifr.contentWindow) {
          ifr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'ytInstantAudioBridgeIframe', channel: 'widget' }), '*');
        }
      } catch (_) {}
    }

    _stopYtAudioBridge() {
      this._ytBridgePaused = true;
      this._ytBridgePlayerState = -1;
      this._ytBridgeVideoId = '';
      this._ytPendingCue = null;
      if (this._ytBridgeListenTimer) {
        clearInterval(this._ytBridgeListenTimer);
        this._ytBridgeListenTimer = null;
      }
      if (!this._ytGameplayActive) {
        this._sendYtBridgeCommand('pauseVideo', []);
        this._ytBridgeIframeRef = null;
        try {
          const host = document.getElementById('ytInstantAudioBridgeHost');
          if (host) host.innerHTML = '';
        } catch (_) {}
      }
    }

    _resetAudioElementCleanly(el) {
      if (!el) return;
      try {
        el.pause();
        el.volume = 0;
        el.removeAttribute('src');
        el.load();
      } catch (_) {}
    }

    _startYtAudioBridge(videoId, startSec, reqId) {
      if (!videoId || reqId !== this._playRequestId) return false;
      try {
        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }
        ++this._audioSrcOp;
        if (this._seekGuard) this._seekGuard = null;
        this._resetAudioElementCleanly(this.previewAudio);
        this._resetAudioElementCleanly(this.fullAudio);
        this._fullAudioIsLocalBlob = false;
        const safeStart = Math.max(0, Math.floor(Number(startSec) || 0));
        this._ytBridgeVideoId = videoId;
        this._ytBridgeBaseSec = safeStart;
        this._ytBridgeStartWallMs = performance.now();
        this._ytBridgePlayerState = -1;
        this._ytBridgePaused = false;
        this.activeSourceType = 'yt_bridge';
        this.isPlayingFlag = true;
        this.isLoadingTrack = false;
        this._setLoadingHintVisible(false);
        this._syncPlayPauseIcons(true);

        let host = document.getElementById('ytInstantAudioBridgeHost');
        if (!host) {
          host = document.createElement('div');
          host.id = 'ytInstantAudioBridgeHost';
          host.style.cssText = 'position:fixed;width:2px;height:2px;bottom:0;left:0;opacity:0.01;pointer-events:none;z-index:-1;overflow:hidden;';
          document.body.appendChild(host);
        }
        const origin = encodeURIComponent((window.location && window.location.origin) || 'https://renacer.onrender.com');
        host.innerHTML = `<iframe id="ytInstantAudioBridgeIframe" width="200" height="112" src="https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=0&controls=0&vq=small&cc_load_policy=0&disablekb=1&fs=0&playsinline=1&enablejsapi=1&start=${safeStart}&origin=${origin}" allow="autoplay; encrypted-media"></iframe>`;
        const ifr = document.getElementById('ytInstantAudioBridgeIframe');
        this._ytBridgeIframeRef = ifr;
        if (this._ytBridgeListenTimer) clearInterval(this._ytBridgeListenTimer);
        let handshakeTicks = 0;
        this._ytBridgeListenTimer = setInterval(() => {
          handshakeTicks++;
          if (reqId !== this._playRequestId || (this.activeSourceType !== 'yt_bridge' && !this._ytGameplayActive) || handshakeTicks > 32) {
            clearInterval(this._ytBridgeListenTimer);
            this._ytBridgeListenTimer = null;
            return;
          }
          this._sendYtBridgeListeningHandshake();
          if (this._ytBridgePlayerState === 1 && handshakeTicks > 3) {
            clearInterval(this._ytBridgeListenTimer);
            this._ytBridgeListenTimer = null;
          }
        }, 250);
        if (ifr) {
          ifr.addEventListener('load', () => {
            if (reqId !== this._playRequestId || this.activeSourceType !== 'yt_bridge') return;
            this._sendYtBridgeListeningHandshake();
            this._sendYtBridgeCommand('addEventListener', ['onReady']);
            this._sendYtBridgeCommand('addEventListener', ['onStateChange']);
            this._sendYtBridgeCommand('setPlaybackQuality', ['small']);
            this._sendYtBridgeCommand('unMute', []);
            this._sendYtBridgeCommand('setVolume', [Math.round(this._getMasterVolume() * 100)]);
            if (this.playbackRate && Math.abs(this.playbackRate - 1.0) > 0.01) {
              this._sendYtBridgeCommand('setPlaybackRate', [this.playbackRate]);
            }
            this._sendYtBridgeCommand('playVideo', []);
          }, { once: true });
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    _mountYtGameplayIframe(videoId, startSec = 0, autoPlay = false, volPct = 90) {
      let host = document.getElementById('ytInstantAudioBridgeHost');
      if (!host) {
        host = document.createElement('div');
        host.id = 'ytInstantAudioBridgeHost';
        document.body.appendChild(host);
      }
      // Contenedor ultra-minimo 16x9 fuera de pantalla + calidad tiny (144p) para minimizar coste de decodificacion GPU durante 120 FPS
      host.style.cssText = 'position:fixed;width:16px;height:9px;left:-420px;top:-420px;opacity:0.001;pointer-events:none;z-index:-1;overflow:hidden;contain:strict;transform:translateZ(0);';
      const origin = encodeURIComponent((window.location && window.location.origin) || 'https://renacer.onrender.com');
      const safeStart = Math.max(0, Math.floor(Number(startSec) || 0));
      const ap = autoPlay ? 1 : 0;
      this._ytGameplayIframeReady = false;
      this._ytBridgePlayerState = -1;
      host.innerHTML = `<iframe id="ytInstantAudioBridgeIframe" width="16" height="9" src="https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=${ap}&mute=0&controls=0&modestbranding=1&rel=0&iv_load_policy=3&cc_load_policy=0&disablekb=1&fs=0&vq=tiny&playsinline=1&enablejsapi=1&start=${safeStart}&origin=${origin}" allow="autoplay; encrypted-media"></iframe>`;
      const ifr = document.getElementById('ytInstantAudioBridgeIframe');
      this._ytBridgeIframeRef = ifr;

      if (this._ytBridgeListenTimer) clearInterval(this._ytBridgeListenTimer);
      let handshakeTicks = 0;
      this._ytBridgeListenTimer = setInterval(() => {
        handshakeTicks++;
        if (!this._ytGameplayActive || handshakeTicks > 32) {
          clearInterval(this._ytBridgeListenTimer);
          this._ytBridgeListenTimer = null;
          return;
        }
        this._sendYtBridgeListeningHandshake();
        if (this._ytBridgePlayerState === 1 && handshakeTicks >= 2) {
          clearInterval(this._ytBridgeListenTimer);
          this._ytBridgeListenTimer = null;
        }
      }, 260);

      if (ifr) {
        ifr.addEventListener('load', () => {
          if (!this._ytGameplayActive || this._ytGameplayVideoId !== videoId) return;
          this._ytGameplayIframeReady = true;
          this._sendYtBridgeListeningHandshake();
          this._sendYtBridgeCommand('addEventListener', ['onReady']);
          this._sendYtBridgeCommand('addEventListener', ['onStateChange']);
          this._sendYtBridgeCommand('setPlaybackQuality', ['tiny']);
          if (!this._ytGameplayPaused) {
            this._sendYtBridgeCommand('unMute', []);
            this._sendYtBridgeCommand('setVolume', [this._ytGameplayPendingVol || volPct]);
            if (this._ytGameplayRate && Math.abs(this._ytGameplayRate - 1.0) > 0.01) {
              this._sendYtBridgeCommand('setPlaybackRate', [this._ytGameplayRate]);
            }
            this._sendYtBridgeCommand('playVideo', []);
          } else {
            this._sendYtBridgeCommand('pauseVideo', []);
          }
        }, { once: true });
      }
      return ifr;
    }

    prepareYtBridgeForGameplay(videoId) {
      if (!videoId) return false;
      try {
        const alreadyMountedSame = Boolean(
          this._ytGameplayVideoId === videoId &&
          this._ytBridgeIframeRef &&
          this._ytBridgeIframeRef.isConnected
        );
        this._ytGameplayActive = true;
        this._ytGameplayVideoId = videoId;
        this._ytGameplayBaseSec = 0;
        this._ytGameplayStartWallMs = performance.now();
        this._ytGameplayPaused = true;
        this._ytGameplayHasStartedPlaying = false;
        this._ytGameplayRate = 1.0;
        this._ytGameplayPendingVol = 90;
        // Precargar el iframe durante la cuenta atras para evitar tirones en el frame 0 al empezar a caer notas
        if (!alreadyMountedSame) {
          this._mountYtGameplayIframe(videoId, 0, false, 90);
        } else {
          this._sendYtBridgeCommand('pauseVideo', []);
          this._sendYtBridgeCommand('seekTo', [0, true]);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    playYtBridgeForGameplay(videoId, startSec = 0, vol = 0.9, rate = 1.0) {
      if (!videoId) return false;
      try {
        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }
        const safeStart = Math.max(0, Number(startSec) || 0);
        const volPct = Math.max(5, Math.min(100, Math.round((Number(vol) || 0.9) * 100)));
        const sameMounted = Boolean(
          this._ytGameplayVideoId === videoId &&
          this._ytBridgeIframeRef &&
          this._ytBridgeIframeRef.isConnected
        );
        this._ytGameplayActive = true;
        this._ytGameplayVideoId = videoId;
        this._ytGameplayBaseSec = safeStart;
        this._ytGameplayStartWallMs = performance.now();
        this._ytGameplayPaused = false;
        this._ytGameplayRate = Number(rate) || 1.0;
        this._ytGameplayPendingVol = volPct;

        if (sameMounted) {
          this._sendYtBridgeCommand('setPlaybackQuality', ['small']);
          this._sendYtBridgeCommand('unMute', []);
          this._sendYtBridgeCommand('setVolume', [volPct]);
          if (Math.abs(this._ytGameplayRate - 1.0) > 0.01) {
            this._sendYtBridgeCommand('setPlaybackRate', [this._ytGameplayRate]);
          }
          if (safeStart > 0.15) {
            this._lastGameplaySeekWallMs = performance.now();
            this._sendYtBridgeCommand('seekTo', [+safeStart.toFixed(2), true]);
          }
          this._sendYtBridgeCommand('playVideo', []);
          return true;
        }

        this._ytGameplayHasStartedPlaying = false;
        this._mountYtGameplayIframe(videoId, safeStart, true, volPct);
        return true;
      } catch (_) {
        return false;
      }
    }

    isYtBridgeGameplayClockLive() {
      return Boolean(this._ytGameplayActive && !this._ytGameplayPaused && (this._ytGameplayHasStartedPlaying || this._ytBridgePlayerState === 1));
    }

    pauseYtBridgeForGameplay() {
      this._ytGameplayBaseSec = this.getYtBridgeGameplayTimeSec();
      this._ytGameplayPaused = true;
      this._sendYtBridgeCommand('pauseVideo', []);
    }

    seekYtBridgeForGameplay(sec = 0) {
      const safe = Math.max(0, Number(sec) || 0);
      this._lastGameplaySeekWallMs = performance.now();
      this._ytGameplayBaseSec = safe;
      this._ytGameplayStartWallMs = performance.now();
      if (this._ytGameplayIframeReady || this._ytBridgePlayerState >= 0) {
        this._sendYtBridgeCommand('seekTo', [+safe.toFixed(2), true]);
      }
    }

    setYtBridgeGameplayVolume(vol = 0.9) {
      const volPct = Math.max(0, Math.min(100, Math.round((Number(vol) || 0) * 100)));
      this._ytGameplayPendingVol = volPct;
      this._sendYtBridgeCommand('setVolume', [volPct]);
    }

    setYtBridgeGameplayRate(rate = 1.0) {
      this._ytGameplayBaseSec = this.getYtBridgeGameplayTimeSec();
      this._ytGameplayStartWallMs = performance.now();
      this._ytGameplayRate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
      this._sendYtBridgeCommand('setPlaybackRate', [this._ytGameplayRate]);
    }

    getYtBridgeGameplayTimeSec() {
      if (!this._ytGameplayActive) return 0;
      if (this._ytGameplayPaused) return this._ytGameplayBaseSec || 0;
      if (!this._ytGameplayHasStartedPlaying && this._ytBridgePlayerState !== 1) {
        return this._ytGameplayBaseSec || 0;
      }
      const elapsed = Math.max(0, (performance.now() - (this._ytGameplayStartWallMs || performance.now())) / 1000) * (this._ytGameplayRate || 1.0);
      return (this._ytGameplayBaseSec || 0) + elapsed;
    }

    stopYtBridgeForGameplay() {
      this._ytGameplayActive = false;
      this._ytGameplayPaused = true;
      this._ytGameplayVideoId = '';
      this._ytGameplayIframeReady = false;
      this._ytGameplayHasStartedPlaying = false;
      this._ytBridgePlayerState = -1;
      if (this._ytBridgeListenTimer) {
        clearInterval(this._ytBridgeListenTimer);
        this._ytBridgeListenTimer = null;
      }
      this._sendYtBridgeCommand('pauseVideo', []);
      this._ytBridgeIframeRef = null;
      try {
        const host = document.getElementById('ytInstantAudioBridgeHost');
        if (host) host.innerHTML = '';
      } catch (_) {}
    }

    /**
     * Devuelve SIEMPRE la duración de la canción entera (nunca 30s) para que la barra completa
     * esté disponible desde el segundo 0.
     */
    getTrackFullDurationSec(track = this.currentTrack) {
      const explicitDur = Number(track?.durationSec || track?.duration || 0);
      if (this.fullTrackReady && Number.isFinite(this.fullAudio.duration) && this.fullAudio.duration > 38) {
        if (explicitDur >= 45 && explicitDur <= 420 && this.fullAudio.duration > explicitDur * 1.16) {
          return explicitDur;
        }
        return this.fullAudio.duration;
      }
      if (this.activeSourceType === 'full' && Number.isFinite(this.fullAudio.duration) && this.fullAudio.duration > 38) {
        if (explicitDur >= 45 && explicitDur <= 420 && this.fullAudio.duration > explicitDur * 1.16) {
          return explicitDur;
        }
        return this.fullAudio.duration;
      }
      if (explicitDur > 38) return explicitDur;
      if (track && this.karaokeService) {
        const builtIn = this.karaokeService._findBuiltInCustomSyncedLyrics(track, this._extractTrackYoutubeId(track));
        if (builtIn && builtIn.duration > 40) {
          track.durationSec = builtIn.duration;
          return builtIn.duration;
        }
      }
      const hash = String(track?.id || track?.title || 'song').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
      return 185 + (hash % 45);
    }

    /** Duración fiable (audio cargado o metadato explícito); 0 si solo hay una estimación. */
    getRealDurationSec(track = this.currentTrack) {
      const explicit = Number(track?.durationSec || track?.duration || 0);
      const d = Number(this.fullAudio.duration);
      if (this.currentTrack && track && this.currentTrack.id === track.id && Number.isFinite(d) && d > 38 &&
          (this.fullTrackReady || this.activeSourceType === 'full')) {
        if (explicit >= 45 && explicit <= 420 && d > explicit * 1.16) {
          return explicit;
        }
        return d;
      }
      if (explicit > 38) return explicit;
      if (track && this.karaokeService) {
        const builtIn = this.karaokeService._findBuiltInCustomSyncedLyrics(track, this._extractTrackYoutubeId(track));
        if (builtIn && builtIn.duration > 40) return builtIn.duration;
      }
      return 0;
    }

    /**
     * Pide al servidor que extraiga y cachee el audio de estas pistas con antelación,
     * para que al pulsar play ya esté listo (agrupa y deduplica las peticiones).
     */
    warmTracks(tracks) {
      // Desactivado el pre-calentamiento pesado en servidor para ahorrar 100% de ancho de banda en Render
      // y evitar colas innecesarias; el cliente resuelve en directo por CDN / SoundCloud / YouTube Bridge.
      return;
    }

    getChorusOffsetSec(track = this.currentTrack, fullDur = null) {
      const dur = fullDur || this.getTrackFullDurationSec(track);
      if (Number.isFinite(this._correlatedPreviewStartSec) && this._correlatedPreviewStartSec > 5 && this._correlatedPreviewStartSec < dur - 22) {
        return this._correlatedPreviewStartSec;
      }
      if (Number.isFinite(track?.chorusSec) && track.chorusSec > 10 && track.chorusSec < dur - 25) {
        return track.chorusSec;
      }
      if (this.karaokeService && track) {
        const key = this.karaokeService._makeKey(track);
        const lines = this.karaokeService.cache.get(key);
        if (Array.isArray(lines) && lines.length >= 6 && typeof this.karaokeService._estimateChorusSecFromLyrics === 'function') {
          return this.karaokeService._estimateChorusSecFromLyrics(lines, dur);
        }
      }
      return Math.round(Math.max(26, Math.min(62, dur * 0.27)));
    }

    getCurrentSongTimeSec() {
      if (this._seekGuard && Date.now() < this._seekGuard.untilMs) {
        let rawCur = 0;
        if (this.activeSourceType === 'full') {
          rawCur = Number(this.fullAudio.currentTime) || 0;
        } else if (this.activeSourceType === 'yt_bridge') {
          if (this._ytBridgePaused || this._ytBridgePlayerState !== 1) {
            rawCur = this._ytBridgeBaseSec || 0;
          } else {
            const elapsed = Math.max(0, Math.min(1.2, (performance.now() - this._ytBridgeStartWallMs) / 1000));
            rawCur = (this._ytBridgeBaseSec || 0) + elapsed;
          }
        } else if (this.activeSourceType === 'preview') {
          const base = Number.isFinite(this._correlatedPreviewStartSec)
            ? this._correlatedPreviewStartSec
            : (this.previewBaseOffsetSec || 0);
          rawCur = base + (Number(this.previewAudio.currentTime) || 0);
        } else {
          rawCur = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : (this.previewBaseOffsetSec || 0);
        }
        if (Math.abs(rawCur - this._seekGuard.targetSec) <= 2.6) {
          this._seekGuard = null;
          return rawCur;
        }
        return this._seekGuard.targetSec;
      }
      if (this.pendingUserSeekSec !== null && !this.fullTrackReady && this.activeSourceType !== 'full' && this.activeSourceType !== 'yt_bridge') {
        return this.pendingUserSeekSec;
      }
      if (this.isCrossfading && this.fullAudio && !this.fullAudio.paused && Number.isFinite(this.fullAudio.currentTime)) {
        return Number(this.fullAudio.currentTime) || 0;
      }
      if (this.activeSourceType === 'full') {
        return Number(this.fullAudio.currentTime) || 0;
      }
      if (this.activeSourceType === 'yt_bridge') {
        if (this._ytBridgePaused) return this._ytBridgeBaseSec || 0;
        if (this._ytBridgePlayerState !== 1) {
          return this._ytBridgeBaseSec || 0;
        }
        const elapsed = Math.max(0, Math.min(1.8, ((performance.now() - this._ytBridgeStartWallMs) / 1000) * (this.playbackRate || 1.0)));
        const fullDur = this.getTrackFullDurationSec(this.currentTrack);
        return Math.min(fullDur, (this._ytBridgeBaseSec || 0) + elapsed);
      }
      if (this.activeSourceType === 'preview') {
        const fullDur = this.getTrackFullDurationSec(this.currentTrack);
        const base = Number.isFinite(this._correlatedPreviewStartSec)
          ? this._correlatedPreviewStartSec
          : (this.previewBaseOffsetSec || 0);
        return Math.min(fullDur - 0.5, base + (Number(this.previewAudio.currentTime) || 0));
      }
      return this.previewBaseOffsetSec || 0;
    }

    _bindAudioEvents() {
      const onTimeUpdate = () => {
        if (!this.currentTrack) return;
        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }
        const fullDur = this.getTrackFullDurationSec(this.currentTrack);
        const curSongSec = this.getCurrentSongTimeSec();

        // Si el audio completo ya está descargado mientras suena el preview, hacer handoff inmediato correlacionado
        if (this.activeSourceType === 'preview' && this.fullTrackReady && !this.isCrossfading) {
          this._handoffFromPreviewOrPending(this._playRequestId);
        }

        this._updatePlayerProgressUI(curSongSec, fullDur);
        this._updateMediaSessionPosition(curSongSec, fullDur);
        if (this.karaokeService && !this.karaokeService._rafId) {
          this.karaokeService.syncTime(curSongSec);
        }
        if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('tick');
        }
        // Crossfade automático estilo Spotify al acercarse el final de la pista
        if (this.crossfadeSec > 0 && this.repeatMode !== 'one' && this.activeSourceType === 'full' && fullDur > 45 && this._crossfadeTriggeredReqId !== this._playRequestId) {
          const remaining = fullDur - curSongSec;
          if (remaining > 0.4 && remaining <= this.crossfadeSec && (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2500)) {
            this._crossfadeTriggeredReqId = this._playRequestId;
            this._triggerCrossfadeToNext(remaining);
          }
        }
      };

      this.previewAudio.addEventListener('timeupdate', () => {
        if (this.activeSourceType === 'preview') onTimeUpdate();
      });
      this.fullAudio.addEventListener('timeupdate', () => {
        if (this.activeSourceType === 'full') onTimeUpdate();
      });

      this.fullAudio.addEventListener('seeked', () => {
        if (this.activeSourceType !== 'full' || !this._seekGuard) return;
        const guard = this._seekGuard;
        const actual = Number(this.fullAudio.currentTime) || 0;
        if (Math.abs(actual - guard.targetSec) <= 3.0) {
          this._seekGuard = null;
          this._setLoadingHintVisible(false);
          return;
        }
        // Si un stream HTTP remoto truncó o devolvió currentTime a 0 por falta de Range, descargar Blob completo y saltar exacto
        if (!this._fullAudioIsLocalBlob && this.currentTrack && Date.now() < guard.untilMs) {
          this.pendingUserSeekSec = guard.targetSec;
          this._setLoadingHintVisible(true);
          this._ensureFullBlobUpgradeAndSeek(this.currentTrack, guard.targetSec, this._playRequestId);
        }
      });

      // En cuanto fullAudio conoce su duración real, recalibrar la letra LRC para que vaya 100% sincronizada
      let lastRecalDur = 0;
      const isPlausibleAudioDuration = (trackObj, candidateDur) => {
        if (!Number.isFinite(candidateDur) || candidateDur <= 38 || candidateDur > 1200) return false;
        const knownDur = Number(trackObj?.durationSec || trackObj?.duration || 0);
        if (knownDur >= 45 && knownDur <= 420 && candidateDur > knownDur * 1.35) {
          return false;
        }
        return true;
      };
      const onDurationKnown = () => {
        if (!this.currentTrack) return;
        const realDur = Number(this.fullAudio.duration);
        if (!isPlausibleAudioDuration(this.currentTrack, realDur) || Math.abs(realDur - lastRecalDur) < 0.5) return;
        lastRecalDur = realDur;
        if (this.karaokeService) {
          this.karaokeService.recalibrateForActualAudio(this.currentTrack, realDur).catch(() => {});
        }
      };
      this.fullAudio.addEventListener('durationchange', onDurationKnown);
      this.fullAudio.addEventListener('loadedmetadata', () => {
        if (!this.currentTrack) return;
        const realDur = Number(this.fullAudio.duration);
        if (isPlausibleAudioDuration(this.currentTrack, realDur)) {
          this.currentTrack.durationSec = realDur;
          this._updatePlayerProgressUI(this.getCurrentSongTimeSec(), realDur);
          if (this.karaokeService) {
            this.karaokeService.recalibrateForActualAudio(this.currentTrack, realDur).catch(() => {});
          }
        }
      });

      // Ticker de alta precisión (50ms) para que el resaltado de sílabas/líneas de Karaoke, yt_bridge y el Videoclip no tengan retraso
      if (this.karaokeSyncInterval) clearInterval(this.karaokeSyncInterval);
      let ytBridgeTickCounter = 0;
      this.karaokeSyncInterval = setInterval(() => {
        if (!this.currentTrack) return;
        if (window.isGameLoadingOrActive || (window.engine && (window.engine.isRunning || window.engine.isCountingDown))) return;
        ytBridgeTickCounter++;
        if (ytBridgeTickCounter % 3 === 0 && window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('tick');
        }
        if (!this.isPlaying()) return;
        const curSec = this.getCurrentSongTimeSec();
        if (this.karaokeService && !this.karaokeService._rafId) {
          this.karaokeService.syncTime(curSec);
        }
        if (this.activeSourceType === 'yt_bridge') {
          const fullDur = this.getTrackFullDurationSec(this.currentTrack);
          this._updatePlayerProgressUI(curSec, fullDur);
          if (ytBridgeTickCounter % 8 === 0) {
            this._updateMediaSessionPosition(curSec, fullDur);
          }
          if (curSec >= fullDur - 0.5 && (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2000)) {
            this.handleTrackEnded();
          }
        }
      }, 50);

      this.previewAudio.addEventListener('ended', () => {
        if (this.activeSourceType !== 'preview') return;
        this.isPlayingFlag = false;
        this._syncPlayPauseIcons(false);
        this._setLoadingHintVisible(false);
        if (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2000) {
          this.handleTrackEnded();
        }
      });

      this.fullAudio.addEventListener('ended', () => {
        if (this.activeSourceType === 'full' && (!this._lastSeekWallMs || (performance.now() - this._lastSeekWallMs) > 2000)) {
          this.handleTrackEnded();
        }
      });
    }

    _triggerCrossfadeToNext(remainingSec = 3) {
      const fadeMs = Math.max(600, Math.min(4500, Math.round(Math.min(remainingSec, this.crossfadeSec) * 650)));
      const reqId = this._playRequestId;
      const el = this.fullAudio;
      if (!el || el.paused) return;
      const startVol = Number(el.volume) || this._getMasterVolume();
      const steps = 10;
      const stepMs = Math.max(45, Math.round(fadeMs / steps));
      let s = 0;
      const timer = setInterval(() => {
        s++;
        if (reqId !== this._playRequestId || el.paused) {
          clearInterval(timer);
          return;
        }
        el.volume = Math.max(0.02, startVol * (1 - s / steps));
        if (s >= steps) {
          clearInterval(timer);
          if (reqId === this._playRequestId) {
            this.handleTrackEnded({ fromCrossfade: true });
          }
        }
      }, stepMs);
    }

    async handleTrackEnded(opts = {}) {
      if (window.SpotifySuite && typeof window.SpotifySuite.consumeEndOfTrackSleepTimer === 'function') {
        if (window.SpotifySuite.consumeEndOfTrackSleepTimer()) {
          this._stopBothChannelsImmediate({ stopNativeService: true });
          return;
        }
      }

      if (this.repeatMode === 'one' && this.currentTrack) {
        this._crossfadeTriggeredReqId = -1;
        await this.seekToSeconds(0, { ensurePlay: true });
        return;
      }

      const hasMoreInQueue = this.queue.length > 1 && (this.queueIndex < this.queue.length - 1 || this.repeatMode === 'all' || this.smartShuffleEnabled);
      if (hasMoreInQueue) {
        this.nextTrack({ fadeInMs: opts.fromCrossfade ? Math.min(2600, this.crossfadeSec * 450) : 260 });
        return;
      }

      // Autoplay inteligente estilo Spotify cuando termina la cola y Repetición está desactivada
      if (this.autoplayEnabled && this.currentTrack) {
        const seed = this.currentTrack;
        try {
          const pool = (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.getAllCandidatePool === 'function')
            ? window.DiscoverHomeApp.getAllCandidatePool()
            : [];
          const existingIds = new Set(this.queue.map(t => String(t?.id || '')));
          let candidates = pool.filter(t => t && !existingIds.has(String(t.id)) && !this.dnaEngine.dislikes.has(String(t.id)));
          if (candidates.length > 0) {
            const seedVec = this.dnaEngine.encodeTrackVector(seed);
            candidates.sort((a, b) =>
              this.dnaEngine.cosineSimilarity(seedVec, this.dnaEngine.encodeTrackVector(b), true) -
              this.dnaEngine.cosineSimilarity(seedVec, this.dnaEngine.encodeTrackVector(a), true)
            );
            const autoTracks = candidates.slice(0, 6);
            this.queue.push(...autoTracks);
            this.queueIndex = this.queue.length - autoTracks.length;
            this.playTrack(this.queue[this.queueIndex], { syncQueue: false, fadeInMs: opts.fromCrossfade ? Math.min(2400, this.crossfadeSec * 400) : 260 });
            this._renderQueueListInModal();
            if (typeof window.showSuccessToast === 'function') {
              window.showSuccessToast(`Autoplay: continuando con música similar a ${seed.title}`);
            }
            return;
          }
        } catch (_) {}
      }

      this.isPlayingFlag = false;
      this._syncPlayPauseIcons(false);
    }

    async _ensureFullBlobUpgradeAndSeek(track, targetSec, reqId) {
      if (!track || reqId !== this._playRequestId) return;
      try {
        const blob = (this.fullTrackBlob && this.fullTrackBlob.size >= 60000)
          ? this.fullTrackBlob
          : await this.preloadFullTrackInBackground(track);
        if (reqId !== this._playRequestId || !blob || blob.size < 60000) return;
        this.fullTrackBlob = blob;
        if (this.karaokeService) {
          this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), blob).catch(() => {});
        }
        await this._upgradeFullAudioToLocalBlob(blob, targetSec, true, reqId);
      } catch (_) {}
    }

    async _upgradeFullAudioToLocalBlob(blob, seekTargetSec = null, resumeIfPlaying = true, reqId = this._playRequestId) {
      if (!blob || blob.size < 60000 || reqId !== this._playRequestId) return false;
      if (this._fullAudioIsLocalBlob && this.fullTrackBlob === blob) return true;
      const srcOp = ++this._audioSrcOp;
      const wasYtBridge = this.activeSourceType === 'yt_bridge';
      const wasPlaying = Boolean(resumeIfPlaying || this.isPlaying());
      const preserveSec = (seekTargetSec !== null && Number.isFinite(seekTargetSec))
        ? Math.max(0, seekTargetSec)
        : (wasYtBridge
            ? this.getCurrentSongTimeSec()
            : (this.activeSourceType === 'full' ? (Number(this.fullAudio.currentTime) || 0) : 0));

      if (this.fullTrackObjectUrl) {
        try { URL.revokeObjectURL(this.fullTrackObjectUrl); } catch (_) {}
      }
      this.fullTrackObjectUrl = URL.createObjectURL(blob);
      this.fullTrackBlob = blob;
      this._fullAudioIsLocalBlob = true;
      this.fullTrackReady = true;
      this._currentFullAudioTrackId = String(this.currentTrack?.id || '');
      this._seekGuard = { targetSec: preserveSec, untilMs: Date.now() + 2500 };

      this.fullAudio.src = this.fullTrackObjectUrl;
      const applyAtMeta = () => {
        if (reqId !== this._playRequestId || srcOp !== this._audioSrcOp) return;
        const dur = Number(this.fullAudio.duration) || 9999;
        const liveSec = (seekTargetSec !== null && Number.isFinite(seekTargetSec))
          ? Math.max(0, seekTargetSec)
          : (wasYtBridge ? this.getCurrentSongTimeSec() : preserveSec);
        const safePos = Math.max(0, Math.min(dur - 0.5, liveSec));
        this._seekGuard = { targetSec: safePos, untilMs: Date.now() + 2500 };
        try { this.fullAudio.currentTime = safePos; } catch (_) {}
        if (wasPlaying) {
          this.fullAudio.volume = this._getMasterVolume();
          this.fullAudio.play().then(() => {
            if (reqId !== this._playRequestId || srcOp !== this._audioSrcOp) return;
            if (wasYtBridge) {
              this._stopYtAudioBridge();
            }
            this.activeSourceType = 'full';
            this.isPlayingFlag = true;
            this._syncPlayPauseIcons(true);
            this._setLoadingHintVisible(false);
          }).catch(() => {});
        } else if (wasYtBridge) {
          this._stopYtAudioBridge();
          this.activeSourceType = 'full';
          this.isPlayingFlag = false;
          this._syncPlayPauseIcons(false);
          this._setLoadingHintVisible(false);
        }
      };

      if (this.fullAudio.readyState >= 1) {
        applyAtMeta();
      } else {
        this.fullAudio.addEventListener('loadedmetadata', applyAtMeta, { once: true });
      }
      this.pendingUserSeekSec = null;
      return true;
    }

    async _handoffFromPreviewOrPending(reqId) {
      if (this.isCrossfading || !this.fullTrackReady || !this.fullAudio.src || reqId !== this._playRequestId) return;
      if (this.pendingUserSeekSec !== null) {
        const target = this.pendingUserSeekSec;
        this.pendingUserSeekSec = null;
        await this._performTransparentHandoffToFullTrack(target);
        return;
      }

      const prevElapsed = Number(this.previewAudio.currentTime) || 0;
      let targetSec = 0;

      // Correlacionar acústicamente la preview con el audio completo para seguir justo en el estribillo sin saltos
      const prevUrl = this.previewAudio.src || this.currentTrack?.previewUrl || '';
      if (this.fullTrackBlob && prevUrl && /^https?:\/\//i.test(prevUrl) && this.karaokeService && prevElapsed >= 0.4 &&
          typeof this.karaokeService._correlatePreviewOffsetSec === 'function') {
        try {
          const match = await Promise.race([
            this.karaokeService._correlatePreviewOffsetSec(prevUrl, this.fullTrackBlob),
            new Promise(r => setTimeout(() => r(null), 680))
          ]);
          if (reqId !== this._playRequestId || this.isCrossfading) return;
          if (match && Number.isFinite(match.previewStartSec)) {
            this._correlatedPreviewStartSec = match.previewStartSec;
            this.previewBaseOffsetSec = match.previewStartSec;
            const livePrev = Number(this.previewAudio.currentTime) || prevElapsed;
            targetSec = Math.max(0, match.previewStartSec + livePrev);
          }
        } catch (_) {}
      }
      if (reqId !== this._playRequestId) return;
      await this._performTransparentHandoffToFullTrack(targetSec);
    }

    _startListenTracker() {
      if (this.listenTimerInterval) clearInterval(this.listenTimerInterval);
      this.listenedSecondsOnCurrent = 0;
      this.listenTimerInterval = setInterval(() => {
        if (!this.isPlaying() || !this.currentTrack) return;
        this.listenedSecondsOnCurrent += 1;
        if (window.SpotifySuite && typeof window.SpotifySuite.recordListenSecond === 'function') {
          window.SpotifySuite.recordListenSecond(this.currentTrack);
        }
        if (this.listenedSecondsOnCurrent === 25 && this.dnaEngine) {
          this.dnaEngine.recordLongListen(this.currentTrack);
        }
      }, 1000);
    }

    /**
     * Obtiene la URL directa de streaming completo para pistas del catálogo Top (90 canciones CDN)
     * o Comunidad, permitiendo arrancar el audio completo desde 0:00 al instante y 100% sincronizado con LRC.
     */
    _findMatchingTopCatalogSong(track) {
      if (!track) return null;
      if (track._matchedTopCatalogSong !== undefined) return track._matchedTopCatalogSong;
      if (typeof window.getFormattedTopSongsCatalog !== 'function') return null;
      const topList = window.getFormattedTopSongsCatalog() || [];
      if (!Array.isArray(topList) || topList.length === 0) return null;

      if (!window._topCatalogSigLookupMap || window._topCatalogSigLookupSize !== topList.length) {
        const map = new Map();
        for (const s of topList) {
          if (!s) continue;
          const id = String(s.id || '').trim();
          const rawId = String(s.raw_id || id.replace(/^top_/, '')).trim();
          if (id) map.set(`id:${id}`, s);
          if (rawId) map.set(`raw:${rawId}`, s);
          const sig = getCanonicalSongSignature(s.title, s.artist, s);
          if (sig && !map.has(`sig:${sig}`)) map.set(`sig:${sig}`, s);
        }
        window._topCatalogSigLookupMap = map;
        window._topCatalogSigLookupSize = topList.length;
      }

      const id = String(track.id || '').trim();
      const rawId = String(track.raw_id || id.replace(/^top_/, '')).trim();
      const sig = getCanonicalSongSignature(track.title, track.artist, track);
      const matched =
        (id && window._topCatalogSigLookupMap.get(`id:${id}`)) ||
        (rawId && window._topCatalogSigLookupMap.get(`raw:${rawId}`)) ||
        (sig && window._topCatalogSigLookupMap.get(`sig:${sig}`)) ||
        null;

      if (matched) track._matchedTopCatalogSong = matched;
      return matched;
    }

    /**
     * Resuelve el MP3 de estudio de los GitHub Releases para CUALQUIER pista (catálogo Top o no),
     * mediante el mapa exacto de ficheros y el slug artista_titulo (con y sin tildes).
     */
    _resolveTopAudio(track) {
      if (!track) return null;
      const map = window.RELEASE_TAGS_MAP || null;
      const tagOf = (f) => {
        const e = map && map[f];
        return e ? String(Array.isArray(e) ? e[0] : e) : null;
      };
      const direct = (track.audio_url || String(track.id || '').startsWith('top_') || track.is_top_song)
        ? track
        : this._findMatchingTopCatalogSong(track);
      if (direct) {
        const rawId = String(direct.raw_id || direct.id || '').replace(/^top_/, '');
        let file = direct.audio_url || `${rawId}.mp3`;
        if (file === 'artista_starboy.mp3' || rawId === 'artista_starboy') {
          file = 'the_weeknd_ft_daft_punk_starboy.mp3';
        }
        return { filename: file, tag: tagOf(file) || (file === 'the_weeknd_ft_daft_punk_starboy.mp3' ? '9' : null) };
      }
      if (!map) return null;
      if (track._slugTopAudio !== undefined) return track._slugTopAudio;
      const drop = s => String(s || '').toLowerCase().replace(/[^a-z0-9\s_]/g, '').replace(/\s/g, '_');
      const nfd = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s_]/g, '').replace(/\s/g, '_');
      const artist0 = repairSpanishBrokenAccents(String(track.artist || '')).replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
      const primary = artist0.split(/\s*(?:,|&|\/|;|\sx\s|\sfeat\.?\s|\sft\.?\s|\sfeaturing\s)\s*/i)[0] || artist0;
      const title0 = String(track.title || '');
      const titles = [...new Set([title0, repairSpanishBrokenAccents(title0), title0.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').trim()])].filter(Boolean);
      const artists = [...new Set([artist0, primary, String(track.artist || '')])].filter(Boolean);
      for (const a of artists) for (const t of titles) for (const fn of [drop, nfd]) {
        const key = `${fn(a)}_${fn(t)}.mp3`;
        if (map[key]) {
          track._slugTopAudio = { filename: key, tag: tagOf(key) };
          return track._slugTopAudio;
        }
      }
      track._slugTopAudio = null;
      return null;
    }

    /**
     * Obtiene la URL directa de streaming completo para pistas del catálogo Top (Release Packs 3 al 9 CDN)
     * o Comunidad, permitiendo arrancar el audio completo desde 0:00 al instante y 100% sincronizado con LRC.
     */
    _getDirectFullStreamUrl(track, preferReleaseTag = null) {
      if (!track) return '';
      const top = this._resolveTopAudio(track);
      if (top && top.filename) {
        const tag = preferReleaseTag || top.tag || '3';
        const cUrl = `https://github.com/Bruala33/renacer/releases/download/${tag}/${top.filename}`;
        return `https://drive-proxi.jocomomolobruno.workers.dev/?url=${encodeURIComponent(cUrl)}`;
      }
      if (String(track.id || '').startsWith('comm_')) {
        const folder = String(track.id).replace(/^comm_/, '');
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
        return `${baseUrl}/songs/${folder}/audio.mp3`;
      }
      return '';
    }

    _buildServerExtractStreamUrl(track) {
      if (!track) return '';
      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
      const repTitle = repairSpanishBrokenAccents(track.title || '');
      const repArtist = repairSpanishBrokenAccents(track.artist || '');
      const expectedStudioDur = Number(track.durationSec) || 0;
      const vid = this._extractTrackYoutubeId(track);
      const vidParam = vid ? `&videoId=${encodeURIComponent(vid)}` : '';
      const durParam = expectedStudioDur > 45 ? `&durationSec=${Math.round(expectedStudioDur)}` : '';
      return `${baseUrl}/api/v1/audio/extract?title=${encodeURIComponent(repTitle)}&artist=${encodeURIComponent(repArtist)}${vidParam}${durParam}`;
    }

    async _resolveFastStudioPreviewUrl(track) {
      if (!track) return '';
      const repTitle = repairSpanishBrokenAccents(track.title || '').replace(/\(.*?\)|\[.*?\]/g, '').trim();
      const repArtist = repairSpanishBrokenAccents(track.artist || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
      const q = `${repTitle} ${repArtist}`.trim();
      if (!q) return '';
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 1800);
        const resp = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=5`, { signal: ctrl.signal });
        clearTimeout(tid);
        if (resp.ok) {
          const data = await resp.json();
          const results = Array.isArray(data?.results) ? data.results : [];
          const hit = results.find(r => r && (r.artworkUrl100 || r.trackTimeMillis));
          if (hit) {
            if (!track.artworkUrl600 && hit.artworkUrl100) {
              track.artworkUrl600 = String(hit.artworkUrl100).replace(/100x100bb/g, '600x600bb');
            }
            if ((!track.durationSec || track.durationSec < 45) && Number(hit.trackTimeMillis) > 45000) {
              track.durationSec = Math.round(Number(hit.trackTimeMillis) / 1000);
            }
          }
        }
      } catch (_) {}
      return '';
    }

    /**
     * Reproduce SIEMPRE la canción COMPLETA desde 0:00 (sin previews de 30s ni bucles cortos)
     * Devuelve o espera el Blob EXACTO de la fuente que se está reproduciendo actualmente,
     * evitando descargar otra fuente distinta mientras el reproductor reproduce SoundCloud u otro stream directo.
     */
    async getOrAwaitExactPlayingBlob(track, timeoutMs = 16000) {
      if (!track) return null;
      const tid = String(track.id || '');
      if (this.currentTrack && String(this.currentTrack.id || '') === tid && this.fullTrackBlob && this.fullTrackBlob.size >= 50000) {
        return this.fullTrackBlob;
      }
      const pending = this._activeExactBlobPromise;
      if (pending && pending.reqId === this._playRequestId && pending.trackId === tid && pending.promise) {
        try {
          const b = await Promise.race([
            pending.promise,
            new Promise(r => setTimeout(() => r(null), timeoutMs))
          ]);
          if (b && b.size >= 50000) return b;
        } catch (_) {}
      }
      return null;
    }

    /**
     * Inicia la reproducción de la pista SIEMPRE COMPLETA desde 0:00 (CERO previews de 30s)
     * mediante HTML5 <audio> real, arrancando en frío por stream chunked del servidor (/api/v1/audio/extract)
     * en carrera paralela con la extracción directa en cliente y calibración acústica DSP.
     */
    async playTrack(track, options = {}) {
      if (!track) return false;
      const reqId = ++this._playRequestId;
      this.isLoadingTrack = true;
      this._extractTrackYoutubeId(track);
      this.currentTrack = track;
      this.fullTrackReady = false;
      this.fullTrackBlob = null;
      this._fullAudioIsLocalBlob = false;
      this._currentFullAudioTrackId = '';
      this._activeDirectStreamUrl = '';
      this._activeExactBlobPromise = null;
      this.isCrossfading = false;
      this.pendingUserSeekSec = null;
      this._seekGuard = null;
      this._correlatedPreviewStartSec = null;
      this._previewLoopCount = 0;
      this._fullUpgradeExhausted = false;
      this._activeUpgradePromise = null;

      if (typeof window.pauseMenuAmbientMusic === 'function') {
        window.pauseMenuAmbientMusic();
      }
      if (typeof window.stopPreviewCandidateAudio === 'function' && !options.fromThumbnailPreview) {
        window.stopPreviewCandidateAudio(false);
      }

      this._resumeMasterFxIfSuspended();
      this._stopBothChannelsImmediate({ keepNativeSessionAlive: true });

      const miniEl = document.getElementById('spotifyMiniPlayer');
      if (miniEl) {
        miniEl.style.transform = '';
        miniEl.classList.remove('hidden-player');
      }

      const idxInQ = this.queue.findIndex(t => t && String(t.id) === String(track.id));
      if (idxInQ !== -1) {
        this.queueIndex = idxInQ;
        this.queue[idxInQ] = track;
      } else {
        this.queue.unshift(track);
        this.queueIndex = 0;
      }

      const fullDur = this.getTrackFullDurationSec(track);
      const desiredStartSec = typeof options.startOffsetSec === 'number'
        ? Math.max(0, options.startOffsetSec)
        : 0;

      this.previewBaseOffsetSec = desiredStartSec;

      this._updatePlayerMetadataUI(track);
      this._updatePlayerProgressUI(desiredStartSec, fullDur);
      this._updateMediaSessionMetadata(track);
      this._syncRepeatButtonUI();
      this._crossfadeTriggeredReqId = -1;
      if (window.SpotifySuite && typeof window.SpotifySuite.recordTrackStarted === 'function') {
        window.SpotifySuite.recordTrackStarted(track);
      }

      // Enriquecer portada/duración en segundo plano sin bloquear el arranque de audio
      if (!track.artworkUrl600 || !track.durationSec || track.durationSec < 45) {
        this.graphService.enrichTrackMetadata(track).then((enriched) => {
          if (reqId !== this._playRequestId || !enriched) return;
          if (enriched.durationSec && enriched.durationSec > 40 && !this.fullTrackReady) {
            track.durationSec = enriched.durationSec;
            this._updatePlayerProgressUI(this.getCurrentSongTimeSec(), enriched.durationSec);
            if (this.karaokeService) {
              this.karaokeService.recalibrateForActualAudio(track, enriched.durationSec).catch(() => {});
            }
          }
          if (enriched.artworkUrl600) {
            this._updatePlayerMetadataUI(track);
          }
        }).catch(() => {});
      }

      if (this.karaokeService) {
        this.karaokeService.loadAndRenderTrackLyrics(track, this.getRealDurationSec(track)).catch(() => {});
      }

      if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncVideoclipIfActive === 'function') {
        window.DiscoverHomeApp.syncVideoclipIfActive(track);
      }

      if (this._activeServerRaceCtrl) {
        try { this._activeServerRaceCtrl.abort(); } catch (_) {}
        this._activeServerRaceCtrl = null;
      }

      // Descarga silenciosa del Blob EXACTO del mismo stream en reproducción (para calibración acústica DSP del Karaoke y modo Piano).
      // REGLAS DE ORO:
      // 1) JAMÁS reemplaza fullAudio.src ni mata yt_bridge a mitad de reproducción (0 cortes ni cambios de volumen).
      // 2) BLOQUEO DE FUENTE EXACTA: si hay activeStreamUrl (p.ej. SoundCloud CDN sin cabeceras CORS), reintenta
      //    ESE MISMO activeStreamUrl a través de proxies CORS y JAMÁS cae en preloadFullTrackInBackground (YouTube).
      const attachBackgroundDspBlobOnly = (activeStreamUrl = '', preloadOpts = {}) => {
        const cleanActiveUrl = String(activeStreamUrl || '').trim();
        this._activeDirectStreamUrl = cleanActiveUrl;

        const tryFetchAudioBlobFromUrl = async (targetUrl, timeoutMs = 18000) => {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), timeoutMs);
          try {
            const resp = await fetch(targetUrl, { signal: ctrl.signal });
            clearTimeout(tid);
            if (resp && resp.ok) {
              const cType = String(resp.headers.get('content-type') || '').toLowerCase();
              if (!cType.includes('text/html') && !cType.includes('application/json')) {
                const matchedVid = resp.headers.get('X-Video-Id');
                if (matchedVid && !track.videoId) track.videoId = decodeURIComponent(matchedVid);
                const durHdr = Number(resp.headers.get('X-Audio-Duration')) || 0;
                if (durHdr > 45) track.durationSec = durHdr;
                const exactBlob = await resp.blob();
                if (exactBlob && exactBlob.size >= 60000) return exactBlob;
              }
            }
          } catch (_) {
            clearTimeout(tid);
          }
          return null;
        };

        const fetchMatchingBlob = async () => {
          if (preloadOpts && preloadOpts.existingResp) {
            try {
              const matchedVid = preloadOpts.existingResp.headers?.get?.('X-Video-Id');
              if (matchedVid && !track.videoId) track.videoId = decodeURIComponent(matchedVid);
              const durHdr = Number(preloadOpts.existingResp.headers?.get?.('X-Audio-Duration')) || 0;
              if (durHdr > 45) track.durationSec = durHdr;
              const b = await preloadOpts.existingResp.blob();
              if (b && b.size >= 60000) return b;
            } catch (_) {}
          }
          if (cleanActiveUrl && /^(?:https?:\/\/|\/)/i.test(cleanActiveUrl)) {
            const exactCandidates = [cleanActiveUrl];
            const isExternalHttp = /^https?:\/\//i.test(cleanActiveUrl);
            const isAlreadyProxied = /(?:workers\.dev|\/api\/proxy)/i.test(cleanActiveUrl);
            const isOwnServerExtract = /\/api\/v1\/audio\/extract/i.test(cleanActiveUrl);
            if (isExternalHttp && !isAlreadyProxied && !isOwnServerExtract) {
              const enc = encodeURIComponent(cleanActiveUrl);
              exactCandidates.push(`https://drive-proxi.jocomomolobruno.workers.dev/?url=${enc}`);
              exactCandidates.push(`https://tight-breeze-969f.p1822994.workers.dev/?url=${enc}`);
            }
            for (const candUrl of exactCandidates) {
              if (reqId !== this._playRequestId) return null;
              const exactBlob = await tryFetchAudioBlobFromUrl(candUrl, 18000);
              if (exactBlob && exactBlob.size >= 60000) return exactBlob;
            }
            // BLOQUEO DE FUENTE EXACTA: nunca descargar otra pista distinta (p.ej. YouTube) si ya reproducimos activeStreamUrl
            return null;
          }
          // Solo cuando NO había URL directa (p.ej. yt_bridge con videoIdOnly exacto), descargar ese mismo videoId
          return this.preloadFullTrackInBackground(track, preloadOpts);
        };

        const exactPromise = fetchMatchingBlob();
        this._activeExactBlobPromise = {
          reqId,
          trackId: String(track.id || ''),
          promise: exactPromise
        };

        exactPromise.then((blob) => {
          if (reqId !== this._playRequestId || !blob || blob.size < 60000) return;
          this.fullTrackBlob = blob;
          this._storeFullBlobInGlobalCache(track, blob);
          if (this.karaokeService) {
            this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), blob).catch(() => {});
          }
          // Si el usuario solicitó explícitamente un seek pendiente que requirió Blob local, ejecutarlo únicamente entonces
          if (this.pendingUserSeekSec !== null && this.activeSourceType === 'full' && !this._fullAudioIsLocalBlob) {
            const targetSeek = this.pendingUserSeekSec;
            this.pendingUserSeekSec = null;
            this._upgradeFullAudioToLocalBlob(blob, targetSeek, this.isPlaying(), reqId).catch(() => {});
          }
          // Pre-analizar silenciosamente en Web Worker (0 trafico Render, 0 lag UI) para arranque instantaneo al tocar Jugar al Piano
          if (typeof window.preanalyzeTrackBlobInBackground === 'function') {
            setTimeout(() => {
              if (reqId === this._playRequestId && !window.isGameLoadingOrActive) {
                window.preanalyzeTrackBlobInBackground(track, blob).catch(() => {});
              }
            }, 1600);
          }
        }).catch(() => {});
      };

      // 1. Si ya tenemos el Blob completo en caché de memoria, reproducir al instante (0ms) con seek sample-accurate
      const cachedFullBlob = this._getCachedFullBlobForTrack(track);
      if (cachedFullBlob && cachedFullBlob.size >= 80000) {
        this.fullTrackBlob = cachedFullBlob;
        this.fullTrackReady = true;
        this._fullAudioIsLocalBlob = true;
        this._setLoadingHintVisible(false);
        this._currentFullAudioTrackId = String(track.id || '');
        const startedFull = await this._startChannelWithFadeIn(this.fullAudio, cachedFullBlob, 'full', reqId, desiredStartSec, 120);
        this.isLoadingTrack = false;
        if (startedFull) {
          if (this.karaokeService) {
            this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), cachedFullBlob).catch(() => {});
          }
          if (typeof window.preanalyzeTrackBlobInBackground === 'function') {
            setTimeout(() => {
              if (reqId === this._playRequestId && !window.isGameLoadingOrActive) {
                window.preanalyzeTrackBlobInBackground(track, cachedFullBlob).catch(() => {});
              }
            }, 1400);
          }
          this._updatePlayerMetadataUI(track);
          this._startListenTracker();
          return true;
        }
      }

      // 2. Si es pista de Comunidad local, reproducir del archivo local del servidor de inmediato + recalibración DSP
      const isCommTrack = String(track.id || '').startsWith('comm_');
      if (isCommTrack) {
        const commUrl = this._getDirectFullStreamUrl(track, '3');
        if (commUrl) {
          this._currentFullAudioTrackId = String(track.id || '');
          const startedComm = await this._startChannelWithFadeIn(this.fullAudio, commUrl, 'full', reqId, desiredStartSec, 120);
          if (startedComm) {
            this.fullTrackReady = true;
            this._fullAudioIsLocalBlob = false;
            this.isLoadingTrack = false;
            this._setLoadingHintVisible(false);
            this._updatePlayerMetadataUI(track);
            this._startListenTracker();
            attachBackgroundDspBlobOnly(commUrl);
            return true;
          }
        }
      }

      const existingYtVid = this._extractTrackYoutubeId(track);
      if (!isCommTrack && !existingYtVid && !window.RELEASE_TAGS_MAP && typeof window.loadReleaseTagsMap === 'function') {
        await Promise.race([
          window.loadReleaseTagsMap().catch(() => {}),
          new Promise(r => setTimeout(r, 450))
        ]);
        if (reqId !== this._playRequestId) return false;
      }

      const directStreamUrl = (!isCommTrack) ? this._getDirectFullStreamUrl(track) : '';

      // 3. Si tiene URL directa en GitHub Releases (Catálogo Top), reproducir el MP3 de estudio completo desde 0:00 sin cortes posteriores
      if (directStreamUrl) {
        this._setLoadingHintVisible(true);
        this._currentFullAudioTrackId = String(track.id || '');
        let usedUrl = directStreamUrl;
        let startedDirect = await this._startChannelWithFadeIn(this.fullAudio, directStreamUrl, 'full', reqId, desiredStartSec, 110);
        if (!startedDirect && reqId === this._playRequestId) {
          for (const fbTag of ['9', '8', '3']) {
            const fbUrl = this._getDirectFullStreamUrl(track, fbTag);
            if (fbUrl && fbUrl !== directStreamUrl) {
              startedDirect = await this._startChannelWithFadeIn(this.fullAudio, fbUrl, 'full', reqId, desiredStartSec, 110);
              if (startedDirect) {
                usedUrl = fbUrl;
                break;
              }
            }
          }
        }
        if (reqId !== this._playRequestId) return false;
        if (startedDirect) {
          this.fullTrackReady = true;
          this._fullAudioIsLocalBlob = false;
          this.isLoadingTrack = false;
          this._setLoadingHintVisible(false);
          this._updatePlayerMetadataUI(track);
          this._startListenTracker();
          attachBackgroundDspBlobOnly(usedUrl);
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
          }
          return true;
        }
      }

      // 4. Carrera limpia de fuente única (NINGÚN competidor toca this.fullAudio hasta ganar Promise.any):
      //    Compiten stream del servidor (/api/v1/audio/extract), SoundCloud progresivo, Blob cliente
      //    y respaldo YouTube Bridge (cutoff 3.4s) para evitar cortes o cambios de sonido a mitad de canción.
      this._setLoadingHintVisible(true);
      this._currentFullAudioTrackId = String(track.id || '');
      if (desiredStartSec > 0) {
        this.pendingUserSeekSec = desiredStartSec;
        this._seekGuard = { targetSec: desiredStartSec, untilMs: Date.now() + 8000 };
      }

      const rawT4 = repairSpanishBrokenAccents(track.title || '');
      const rawA4 = repairSpanishBrokenAccents(track.artist || '');
      const parsedMeta4 = (typeof window.parseYouTubeMetadataSmart === 'function')
        ? window.parseYouTubeMetadataSmart(rawT4, rawA4)
        : { coreTitle: rawT4, coreArtist: rawA4 };
      const cleanTitle4 = repairSpanishBrokenAccents(parsedMeta4.coreTitle || rawT4);
      const cleanArtist4 = repairSpanishBrokenAccents(
        (parsedMeta4.coreArtist && parsedMeta4.coreArtist.toLowerCase() !== 'youtube')
          ? parsedMeta4.coreArtist
          : rawA4.replace(/^youtube$/i, '').trim()
      );

      const fastVidPromise = existingYtVid
        ? Promise.resolve(existingYtVid)
        : ((typeof window.searchYouTubeOfficialClient === 'function' && cleanTitle4)
            ? window.searchYouTubeOfficialClient(cleanTitle4, cleanArtist4, Number(track.durationSec) || 0)
                .then((ytCands) => {
                  const best = Array.isArray(ytCands) ? ytCands.find(c => c && c.videoId) : null;
                  if (best && best.videoId) {
                    if (!track.videoId) track.videoId = best.videoId;
                    if (best.durationSec > 45 && (!track.durationSec || track.durationSec < 45)) {
                      track.durationSec = best.durationSec;
                    }
                    return best.videoId;
                  }
                  return '';
                })
                .catch(() => '')
            : Promise.resolve(''));

      // Estrategia Cero-Cuota Render: competir primero únicamente con fuentes directas de cliente (0 bytes Render).
      // Solo si TODAS las fuentes directas fallan se recurre a /api/v1/audio/extract como último respaldo.
      const progressiveExtractUrl = this._buildServerExtractStreamUrl(track);
      const srvRaceCtrl = new AbortController();
      this._activeServerRaceCtrl = srvRaceCtrl;
      const runServerFallback = async () => {
        if (!progressiveExtractUrl) throw new Error('no_server_url');
        const tid = setTimeout(() => srvRaceCtrl.abort(), 14000);
        try {
          const resp = await fetch(progressiveExtractUrl, { signal: srvRaceCtrl.signal });
          clearTimeout(tid);
          if (!resp || !resp.ok) throw new Error('server_stream_http');
          const cType = String(resp.headers.get('content-type') || '').toLowerCase();
          if (!cType.startsWith('audio/') && !cType.includes('octet-stream')) {
            throw new Error('server_stream_ctype');
          }
          return { mode: 'server_stream', url: progressiveExtractUrl, resp };
        } catch (err) {
          clearTimeout(tid);
          throw err;
        }
      };

      const hasExplicitYtVid = Boolean(this._extractTrackYoutubeId(track));
      let scRejectedEarly = false;
      const soundCloudProgRace = (typeof window.resolveSoundCloudProgressiveUrlClient === 'function' && cleanTitle4)
        ? (async () => {
            try {
              const scProg = await window.resolveSoundCloudProgressiveUrlClient(
                cleanTitle4,
                cleanArtist4,
                10,
                track._scRawTrack || null,
                hasExplicitYtVid ? 92 : 68
              ).catch(() => null);
              if (!scProg || !scProg.url) throw new Error('no_sc_prog_url');
              const expectedTrackDur = Number(track.durationSec || track.duration || 0);
              const scDur = Number(scProg.durationSec || 0);
              const maxDurDiff = hasExplicitYtVid ? 8 : 12;
              if (expectedTrackDur > 45 && scDur > 40 && Math.abs(scDur - expectedTrackDur) > maxDurDiff) {
                throw new Error('sc_duration_mismatch');
              }
              return {
                mode: 'sc_url',
                url: scProg.url,
                durationSec: scDur,
                thumbnail: scProg.thumbnail || ''
              };
            } catch (e) {
              scRejectedEarly = true;
              throw e;
            }
          })()
        : (() => { scRejectedEarly = true; return Promise.reject(new Error('no_sc_resolver')); })();

      const clientBlobRace = (async () => {
        const blob = await this.preloadFullTrackInBackground(track, { excludeServer: true });
        if (!blob || blob.size < 80000) throw new Error('client_blob_failed');
        return { mode: 'blob', blob };
      })();

      let fastBridgeTid = null;
      const ytBridgeFastStarter = (async () => {
        const vid = await fastVidPromise;
        if (!vid || reqId !== this._playRequestId) throw new Error('no_yt_vid');
        // Si SoundCloud ya rechazó el match exacto y tenemos videoId de YouTube, arrancar mucho más rápido (950ms en vez de 2600ms)
        await Promise.race([
          new Promise((resolve) => {
            fastBridgeTid = setTimeout(resolve, hasExplicitYtVid ? 1850 : 2500);
          }),
          soundCloudProgRace.catch(() => new Promise((r) => setTimeout(r, hasExplicitYtVid ? 650 : 1200)))
        ]);
        if (reqId !== this._playRequestId) throw new Error('stale_req');
        return { mode: 'yt_bridge', videoId: vid };
      })();

      let winner = null;
      try {
        try {
          winner = await Promise.any([soundCloudProgRace, clientBlobRace, ytBridgeFastStarter]);
        } catch (_) {
          if (reqId !== this._playRequestId) return false;
          winner = await runServerFallback();
        }
        if (reqId !== this._playRequestId) {
          try { srvRaceCtrl.abort(); } catch (_) {}
          return false;
        }
        if (winner && winner.mode !== 'server_stream') {
          try { srvRaceCtrl.abort(); } catch (_) {}
        }

        if (winner && winner.mode === 'blob' && winner.blob) {
          this.fullTrackBlob = winner.blob;
          this._fullAudioIsLocalBlob = true;
          this.fullTrackReady = true;
          this._currentFullAudioTrackId = String(track.id || '');
          const effectiveStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
          this.pendingUserSeekSec = null;
          const startedBlob = await this._startChannelWithFadeIn(this.fullAudio, winner.blob, 'full', reqId, effectiveStart, 110);
          if (reqId !== this._playRequestId) return false;
          if (startedBlob) {
            this.isLoadingTrack = false;
            this._setLoadingHintVisible(false);
            if (this.karaokeService) {
              this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), winner.blob).catch(() => {});
            }
            this._updatePlayerMetadataUI(track);
            this._startListenTracker();
            if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
              window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
            }
            return true;
          }
        }

        if (winner && winner.mode === 'sc_url' && winner.url) {
          if (winner.durationSec > 45 && (!track.durationSec || track.durationSec < 45)) {
            track.durationSec = winner.durationSec;
          }
          const effectiveStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
          const startedSc = await this._startChannelWithFadeIn(this.fullAudio, winner.url, 'full', reqId, effectiveStart, 110);
          if (reqId !== this._playRequestId) return false;
          if (startedSc) {
            this.pendingUserSeekSec = null;
            this.fullTrackReady = true;
            this._fullAudioIsLocalBlob = false;
            this.isLoadingTrack = false;
            this._setLoadingHintVisible(false);
            this._updatePlayerMetadataUI(track);
            this._startListenTracker();
            attachBackgroundDspBlobOnly(winner.url, { excludeServer: true });
            if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
              window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
            }
            return true;
          }
        }

        if (winner && winner.mode === 'server_stream' && winner.url) {
          const effectiveStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
          const startedSrv = await this._startChannelWithFadeIn(this.fullAudio, winner.url, 'full', reqId, effectiveStart, 110);
          if (reqId !== this._playRequestId) return false;
          if (startedSrv) {
            this.fullTrackReady = true;
            this._fullAudioIsLocalBlob = false;
            this.isLoadingTrack = false;
            this._setLoadingHintVisible(false);
            this._updatePlayerMetadataUI(track);
            this._startListenTracker();
            attachBackgroundDspBlobOnly(winner.url, { excludeServer: false, existingResp: winner.resp });
            const targetSeek = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : (desiredStartSec > 0 ? desiredStartSec : null);
            if (targetSeek !== null && targetSeek > 0 && Math.abs((Number(this.fullAudio.currentTime) || 0) - targetSeek) > 2.5) {
              this.pendingUserSeekSec = targetSeek;
              this._seekGuard = { targetSec: targetSeek, untilMs: Date.now() + 8000 };
            } else if (this.pendingUserSeekSec !== null) {
              this.pendingUserSeekSec = null;
            }
            if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
              window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
            }
            return true;
          }
          try { srvRaceCtrl.abort(); } catch (_) {}
        }

        if (winner && winner.mode === 'yt_bridge' && winner.videoId) {
          const bridgeStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
          this.pendingUserSeekSec = null;
          if (this._startYtAudioBridge(winner.videoId, bridgeStart, reqId)) {
            this._updatePlayerMetadataUI(track);
            this._startListenTracker();
            if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
              window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
            }
            // Descargar solo el audio cliente del MISMO videoId para calibracion DSP sin gastar cuota Render
            attachBackgroundDspBlobOnly('', { excludeServer: true, videoIdOnly: winner.videoId });
            return true;
          }
        }
      } catch (_) {
        try { srvRaceCtrl.abort(); } catch (__) {}
      } finally {
        if (fastBridgeTid) {
          clearTimeout(fastBridgeTid);
          fastBridgeTid = null;
        }
        if (this._activeServerRaceCtrl === srvRaceCtrl && (!winner || winner.mode !== 'server_stream')) {
          this._activeServerRaceCtrl = null;
        }
      }

      if (reqId !== this._playRequestId) return false;

      // 5. Respaldo inmediato vía YouTube Bridge si existe videoId + descarga DSP emparejada en segundo plano (sin cortes)
      const ytFallbackVid = this._extractTrackYoutubeId(track) || (await Promise.race([
        fastVidPromise,
        new Promise(r => setTimeout(() => r(''), 1200))
      ]).catch(() => ''));
      if (reqId !== this._playRequestId) return false;
      if (ytFallbackVid) {
        const bridgeStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
        this.pendingUserSeekSec = null;
        if (this._startYtAudioBridge(ytFallbackVid, bridgeStart, reqId)) {
          this._updatePlayerMetadataUI(track);
          this._startListenTracker();
          attachBackgroundDspBlobOnly('', { excludeServer: true, videoIdOnly: ytFallbackVid });
          return true;
        }
      }

      // 6. Ultimo respaldo solo si tampoco se hallo video de YouTube (primero cliente, luego servidor)
      let fullBlob = await this.preloadFullTrackInBackground(track, { excludeServer: true });
      if ((!fullBlob || fullBlob.size < 80000) && reqId === this._playRequestId) {
        fullBlob = await this.preloadFullTrackInBackground(track, { excludeServer: false });
      }
      if (reqId !== this._playRequestId) return false;
      if (fullBlob && fullBlob.size >= 80000) {
        this.fullTrackBlob = fullBlob;
        this._fullAudioIsLocalBlob = true;
        this.fullTrackReady = true;
        this._currentFullAudioTrackId = String(track.id || '');
        if (this.karaokeService) {
          this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), fullBlob).catch(() => {});
        }
        const effectiveStart = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : desiredStartSec;
        this.pendingUserSeekSec = null;
        const startedBlob = await this._startChannelWithFadeIn(this.fullAudio, fullBlob, 'full', reqId, effectiveStart, 110);
        if (reqId !== this._playRequestId) return false;
        if (startedBlob) {
          this.isLoadingTrack = false;
          this._setLoadingHintVisible(false);
          this._updatePlayerMetadataUI(track);
          this._startListenTracker();
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
          }
          return true;
        }
      }

      this.isLoadingTrack = false;
      this._setLoadingHintVisible(false);
      return false;
    }

    /**
     * Analizador acústico de onda y presencia vocal (420-2800 Hz Mid/Side) libre de preflight CORS:
     * Detecta el inicio real de la música y correlaciona frases y pausas de respiración
     * con la letra de estudio consensuada para calcular el desplazamiento exacto al milisegundo.
     */
    async _decodeAndStoreWaveformProfile(track, key, arrayBufOrAudioBuffer, maxSeconds = 62, isFullPass = false, allowDuringGamePrep = false) {
      if (!arrayBufOrAudioBuffer) return false;
      const isActivelyPlayingPiano = Boolean(window.engine && (window.engine.isRunning || window.engine.isCountingDown));
      if (isActivelyPlayingPiano || (!allowDuringGamePrep && window.isGameLoadingOrActive)) return false;

      let decoded = null;
      if (typeof arrayBufOrAudioBuffer.getChannelData === 'function') {
        decoded = arrayBufOrAudioBuffer;
      } else {
        if (!arrayBufOrAudioBuffer.byteLength || arrayBufOrAudioBuffer.byteLength < 24576) return false;
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OfflineCtx) return false;
        const offCtx = new OfflineCtx(1, 44100 * 2, 44100);
        decoded = await offCtx.decodeAudioData(arrayBufOrAudioBuffer.slice(0));
      }
      const decDur = decoded ? (decoded.duration || (decoded.length / (decoded.sampleRate || 44100))) : 0;
      if (!decoded || decDur < 8) return false;

      const sr = decoded.sampleRate || 44100;
      const maxAnalyzeSamples = Math.min(decoded.length, Math.floor(sr * maxSeconds));
      const ch0 = decoded.getChannelData(0);
      const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;

      const hopSec = 0.025;
      const hopSamples = Math.max(1, Math.round(sr * hopSec));
      const nFrames = Math.floor(maxAnalyzeSamples / hopSamples);
      if (nFrames < 160) return false;

      // Filtro pasa-banda formante vocal (420 Hz - 2800 Hz) + banda consonántica/sibilante (2800 Hz+) + separación Mid/Side estéreo a 25ms (40 fps)
      const dt = 1.0 / sr;
      const rcHp = 1.0 / (2.0 * Math.PI * 420.0);
      const aHp = rcHp / (rcHp + dt);
      const rcLp = 1.0 / (2.0 * Math.PI * 2800.0);
      const aLp = dt / (rcLp + dt);

      let hpL = 0, prevInL = 0, lpL = 0;
      let hpR = 0, prevInR = 0, lpR = 0;

      const fullDb = new Float32Array(nFrames);
      const vocMidDb = new Float32Array(nFrames);
      const vocCurve = new Float32Array(nFrames);
      const sibDb = new Float32Array(nFrames);

      for (let f = 0; f < nFrames; f++) {
        if (f > 0 && (f % 1400) === 0) {
          const activeNow = Boolean(window.engine && (window.engine.isRunning || window.engine.isCountingDown));
          if (activeNow || (!allowDuringGamePrep && window.isGameLoadingOrActive)) return false;
          await new Promise(r => setTimeout(r, 0));
        }
        const base = f * hopSamples;
        let sumFull = 0;
        let sumMid = 0;
        let sumSide = 0;
        let sumSib = 0;

        for (let j = 0; j < hopSamples; j++) {
          const xL = ch0[base + j];
          const xR = ch1[base + j];
          const mFull = 0.5 * (xL + xR);
          sumFull += mFull * mFull;

          hpL = aHp * (hpL + xL - prevInL);
          prevInL = xL;
          lpL = lpL + aLp * (hpL - lpL);

          hpR = aHp * (hpR + xR - prevInR);
          prevInR = xR;
          lpR = lpR + aLp * (hpR - lpR);

          const mVoc = 0.5 * (lpL + lpR);
          const sVoc = 0.5 * (lpL - lpR);
          const mSib = 0.5 * ((hpL - lpL) + (hpR - lpR));
          sumMid += mVoc * mVoc;
          sumSide += sVoc * sVoc;
          sumSib += mSib * mSib;
        }

        const rmsFull = Math.sqrt(sumFull / hopSamples + 1e-12);
        const rmsMid = Math.sqrt(sumMid / hopSamples + 1e-12);
        const rmsSide = Math.sqrt(sumSide / hopSamples + 1e-12);
        const rmsSib = Math.sqrt(Math.abs(sumSib) / hopSamples + 1e-12);

        const dbf = 20.0 * Math.log10(rmsFull);
        const dbm = 20.0 * Math.log10(rmsMid);
        const dbs = 20.0 * Math.log10(rmsSib);
        const msRatio = Math.max(0.6, Math.min(4.5, rmsMid / (rmsSide + 0.0005)));

        fullDb[f] = dbf;
        vocMidDb[f] = dbm;
        vocCurve[f] = dbm + 4.5 * Math.log2(msRatio);
        sibDb[f] = dbs;
      }

      const sortedFull = Array.from(fullDb).sort((a, b) => a - b);
      const sortedVoc = Array.from(vocMidDb).sort((a, b) => a - b);
      const p90Full = sortedFull[Math.floor(sortedFull.length * 0.90)] || -18;
      const p90Voc = sortedVoc[Math.floor(sortedVoc.length * 0.90)] || -22;
      const thFull = Math.max(-41.5, p90Full - 25.0);
      const thVoc = Math.max(-46.5, p90Voc - 23.0);

      const vocAttack = new Float32Array(nFrames);
      const sylOnset = new Float32Array(nFrames);
      for (let f = 6; f + 4 < nFrames; f++) {
        if (vocMidDb[f] < thVoc - 3.5 && vocMidDb[f + 1] < thVoc - 3.5) continue;
        const preMean = (vocCurve[f - 6] + vocCurve[f - 5] + vocCurve[f - 4] + vocCurve[f - 3] + vocCurve[f - 2] + vocCurve[f - 1]) / 6.0;
        const postMean = (vocCurve[f] + vocCurve[f + 1] + vocCurve[f + 2] + vocCurve[f + 3]) * 0.25;
        const jump = postMean - preMean;
        if (jump > 0 && vocMidDb[f] >= thVoc) vocAttack[f] = jump;

        const dipBefore = Math.min(vocCurve[f - 2], vocCurve[f - 1]);
        const peakAfter = Math.max(vocCurve[f], vocCurve[f + 1]);
        const vowelRise = Math.max(0, peakAfter - dipBefore);
        const consTransition = Math.max(0, (sibDb[f - 1] - vocMidDb[f - 1]) + 11.0) * 0.26;
        const localPeakBonus = (vocCurve[f] >= vocCurve[f - 1] && vocCurve[f] >= vocCurve[f + 1]) ? 1.10 : 0;
        sylOnset[f] = vowelRise + consTransition + localPeakBonus;
      }

      const winFrames = Math.max(1, Math.round(0.60 / hopSec));
      let musicStartSec = 0;
      for (let i = 0; i + winFrames < nFrames; i++) {
        let activeCnt = 0;
        for (let k = 0; k < winFrames; k++) {
          if (fullDb[i + k] >= thFull && vocMidDb[i + k] >= thVoc) activeCnt++;
        }
        if (activeCnt >= Math.ceil(winFrames * 0.80)) {
          musicStartSec = +(i * hopSec).toFixed(2);
          break;
        }
      }

      this.karaokeService.audioWaveformProfiles.set(key, {
        hopSec,
        fullDb,
        vocMidDb,
        vocCurve,
        sibDb,
        vocAttack,
        sylOnset,
        thVoc,
        musicStartSec,
        isFullPass: Boolean(isFullPass || decDur <= maxSeconds + 2)
      });

      return true;
    }

    async _analyzeAndAlignTrackAudioWithLyrics(track, srcOrBlob, reqId) {
      return;
    }

    async _upgradeActivePreviewToFullTrackInBackground(track, reqId) {
      if (!track || reqId !== this._playRequestId) return;
      if (this._activeUpgradePromise) return this._activeUpgradePromise;
      const task = (async () => {
        try {
          const blob = await this.preloadFullTrackInBackground(track);
          if (reqId !== this._playRequestId || !this.currentTrack || this.currentTrack.id !== track.id) return;
          if (blob && blob.size >= 80000) {
            this.fullTrackBlob = blob;
            this._fullAudioIsLocalBlob = true;
            this.fullTrackReady = true;
            this._currentFullAudioTrackId = String(track.id || '');
            if (this.fullTrackObjectUrl) {
              try { URL.revokeObjectURL(this.fullTrackObjectUrl); } catch (_) {}
            }
            this.fullTrackObjectUrl = URL.createObjectURL(blob);
            this.fullAudio.src = this.fullTrackObjectUrl;
            try { this.fullAudio.load(); } catch (_) {}

            if (this.karaokeService) {
              await this.karaokeService.recalibrateForActualAudio(track, this.getTrackFullDurationSec(track), blob).catch(() => {});
            }
            if (reqId !== this._playRequestId || !this.currentTrack || this.currentTrack.id !== track.id) return;

            this._updatePlayerMetadataUI(track);
            if (this.activeSourceType === 'preview') {
              if (this.isPlaying()) {
                await this._handoffFromPreviewOrPending(reqId);
                this._setLoadingHintVisible(false);
              } else {
                const targetPos = this.pendingUserSeekSec !== null ? this.pendingUserSeekSec : 0;
                this.pendingUserSeekSec = null;
                this._resetAudioElementCleanly(this.previewAudio);
                this.fullAudio.volume = this._getMasterVolume();
                this.activeSourceType = 'full';
                this.isPlayingFlag = false;
                this._syncPlayPauseIcons(false);
                this._setLoadingHintVisible(false);
                this._updatePlayerProgressUI(targetPos, this.getTrackFullDurationSec(track));
                const applyPausedSeek = () => {
                  if (reqId !== this._playRequestId) return;
                  try { this.fullAudio.currentTime = targetPos; } catch (_) {}
                };
                if (this.fullAudio.readyState >= 1) applyPausedSeek();
                else this.fullAudio.addEventListener('loadedmetadata', applyPausedSeek, { once: true });
              }
            }
          } else {
            this._fullUpgradeExhausted = true;
            this._setLoadingHintVisible(false);
          }
        } catch (_) {
          this._fullUpgradeExhausted = true;
          this._setLoadingHintVisible(false);
        } finally {
          if (this._activeUpgradePromise === task) {
            this._activeUpgradePromise = null;
          }
        }
      })();
      this._activeUpgradePromise = task;
      return task;
    }

    async _startChannelWithFadeIn(audioEl, srcOrBlob, channelType, reqId, startSec = 0, fadeInMs = 260) {
      if (reqId !== this._playRequestId) return false;
      const srcOp = ++this._audioSrcOp;
      if (reqId !== this._playRequestId || srcOp !== this._audioSrcOp) return false;
      try {
        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }
        if (srcOrBlob instanceof Blob) {
          if (this.fullTrackObjectUrl) {
            try { URL.revokeObjectURL(this.fullTrackObjectUrl); } catch (_) {}
          }
          this.fullTrackObjectUrl = URL.createObjectURL(srcOrBlob);
          audioEl.src = this.fullTrackObjectUrl;
        } else if (audioEl.src !== srcOrBlob) {
          audioEl.src = srcOrBlob;
        }
        if (channelType === 'full') {
          this._fullAudioIsLocalBlob = (srcOrBlob instanceof Blob) || String(audioEl.src || '').startsWith('blob:');
        }

        const targetVol = this._getMasterVolume();
        audioEl.volume = 0.01;
        if (startSec > 0) {
          this._seekGuard = { targetSec: startSec, untilMs: Date.now() + 2400 };
        }

        const applySeek = () => {
          if (reqId !== this._playRequestId || srcOp !== this._audioSrcOp) return;
          try {
            if (startSec > 0) {
              const maxDur = Number(audioEl.duration) || 9999;
              audioEl.currentTime = Math.min(startSec, Math.max(0, maxDur - 0.8));
            } else {
              audioEl.currentTime = 0;
            }
          } catch (_) {}
        };
        if (audioEl.readyState >= 1) {
          applySeek();
        } else {
          audioEl.addEventListener('loadedmetadata', applySeek, { once: true });
        }

        await audioEl.play();
        if (reqId !== this._playRequestId) {
          audioEl.pause();
          return false;
        }
        if (srcOp !== this._audioSrcOp) {
          if (this.activeSourceType === 'yt_bridge') {
            try { audioEl.pause(); } catch (_) {}
          }
          return false;
        }

        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }

        this.activeSourceType = channelType;
        this.isPlayingFlag = true;
        this._syncPlayPauseIcons(true);
        this._applyPlaybackRateToChannels();
        if (channelType === 'full' && this.eqEnabled && this.eqBands.some(v => Math.abs(v) >= 0.25) && this._isAudioElSafeForWebAudioFx(audioEl)) {
          this.ensureMasterFxBus(audioEl).then(() => this.applyEqualizerSettings()).catch(() => {});
        }

        const steps = 8;
        const stepMs = Math.max(15, Math.round(fadeInMs / steps));
        let curStep = 0;
        const fadeTimer = setInterval(() => {
          curStep++;
          if (reqId !== this._playRequestId || srcOp !== this._audioSrcOp || audioEl.paused) {
            clearInterval(fadeTimer);
            return;
          }
          const ratio = Math.min(1, curStep / steps);
          audioEl.volume = Math.min(1, targetVol * ratio);
          if (curStep >= steps) clearInterval(fadeTimer);
        }, stepMs);

        return true;
      } catch (_) {
        return false;
      }
    }

    async _performTransparentHandoffToFullTrack(targetPositionSec = 0, options = {}) {
      if (this.isCrossfading || !this.currentTrack) return;
      this.isCrossfading = true;
      const reqId = this._playRequestId;
      let fadeIntervalActive = false;
      try {
        const fullDur = this.getTrackFullDurationSec(this.currentTrack);
        const safeSeek = Math.min(Math.max(0, targetPositionSec), Math.max(0, fullDur - 1.5));
        this._seekGuard = { targetSec: safeSeek, untilMs: Date.now() + 2600 };

        const cachedBlob = (this.fullTrackBlob && this.fullTrackBlob.size >= 80000)
          ? this.fullTrackBlob
          : this._getCachedFullBlobForTrack(this.currentTrack);
        if (cachedBlob && cachedBlob.size >= 80000) {
          try { this.previewAudio.pause(); } catch (_) {}
          this._fullAudioIsLocalBlob = true;
          this._currentFullAudioTrackId = String(this.currentTrack.id || '');
          await this._startChannelWithFadeIn(this.fullAudio, cachedBlob, 'full', reqId, safeSeek, options.instant ? 80 : 150);
          this.fullTrackReady = true;
          this.pendingUserSeekSec = null;
          this._setLoadingHintVisible(false);
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeSeek);
          }
          return;
        }

        // Si fullAudio ya contiene una URL blob:/local lista (por ejemplo en _upgradeActivePreviewToFullTrackInBackground o tests)
        if ((this._fullAudioIsLocalBlob || String(this.fullAudio.src || '').startsWith('blob:')) && this.fullAudio.src) {
          this._currentFullAudioTrackId = String(this.currentTrack.id || '');
          if (this.fullAudio.readyState < 1) {
            await new Promise((resolve) => {
              const tid = setTimeout(resolve, 1500);
              this.fullAudio.addEventListener('loadedmetadata', () => { clearTimeout(tid); resolve(); }, { once: true });
            });
          }
          if (reqId !== this._playRequestId) return;

          try { this.fullAudio.currentTime = safeSeek; } catch (_) {}
          this.fullAudio.volume = 0.01;
          await this.fullAudio.play();
          if (reqId !== this._playRequestId) {
            try { this.fullAudio.pause(); } catch (_) {}
            return;
          }

          this.activeSourceType = 'full';
          this.fullTrackReady = true;
          this.pendingUserSeekSec = null;
          this.isPlayingFlag = true;
          this._syncPlayPauseIcons(true);
          this._setLoadingHintVisible(false);

          const prevStartVol = Number(this.previewAudio.volume) || 0.85;
          const targetVol = this._getMasterVolume();
          const steps = options.instant ? 4 : 10;
          const stepMs = options.instant ? 18 : 26;
          let step = 0;
          fadeIntervalActive = true;
          const xfTimer = setInterval(() => {
            step++;
            if (reqId !== this._playRequestId) {
              clearInterval(xfTimer);
              this.isCrossfading = false;
              return;
            }
            const t = Math.min(1, step / steps);
            this.fullAudio.volume = Math.min(1, targetVol * t);
            try { this.previewAudio.volume = Math.max(0, prevStartVol * (1 - t)); } catch (_) {}
            if (step >= steps) {
              clearInterval(xfTimer);
              try { this.previewAudio.pause(); } catch (_) {}
              this.isCrossfading = false;
            }
          }, stepMs);

          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeSeek);
          }
          return;
        }

        if (!this.fullAudio.src || this.activeSourceType !== 'full') {
          const directUrl3 = this._getDirectFullStreamUrl(this.currentTrack, '3');
          const streamUrl = directUrl3 || this._buildServerExtractStreamUrl(this.currentTrack);
          this._currentFullAudioTrackId = String(this.currentTrack.id || '');
          try { this.previewAudio.pause(); } catch (_) {}
          let ok = await this._startChannelWithFadeIn(this.fullAudio, streamUrl, 'full', reqId, safeSeek, 150);
          if (!ok && directUrl3 && reqId === this._playRequestId) {
            const directUrl8 = this._getDirectFullStreamUrl(this.currentTrack, '8');
            if (directUrl8) {
              ok = await this._startChannelWithFadeIn(this.fullAudio, directUrl8, 'full', reqId, safeSeek, 150);
            }
          }
          if (!ok && reqId === this._playRequestId) {
            const blob = await this.preloadFullTrackInBackground(this.currentTrack);
            if (blob && reqId === this._playRequestId) {
              this._fullAudioIsLocalBlob = true;
              await this._startChannelWithFadeIn(this.fullAudio, blob, 'full', reqId, safeSeek, 150);
            }
          }
          this.fullTrackReady = true;
          this.pendingUserSeekSec = null;
          this._setLoadingHintVisible(false);
          return;
        }
        try {
          this.fullAudio.currentTime = safeSeek;
        } catch (_) {}
        this.pendingUserSeekSec = null;
        this._setLoadingHintVisible(false);
      } finally {
        if (!fadeIntervalActive) {
          this.isCrossfading = false;
        }
      }
    }

    _getCachedFullBlobForTrack(track) {
      if (!track || !window._fullTrackBlobCache) return null;
      const id = String(track.id || '');
      const vid = track.videoId ? `yt_${track.videoId}` : '';
      const normKey = typeof window.normalizeSearchText === 'function'
        ? `${window.normalizeSearchText(track.title)}__${window.normalizeSearchText(track.artist)}`
        : '';
      return (
        (id && window._fullTrackBlobCache.get(id)) ||
        (vid && window._fullTrackBlobCache.get(vid)) ||
        (normKey && window._fullTrackBlobCache.get(normKey)) ||
        null
      );
    }

    _storeFullBlobInGlobalCache(track, blob) {
      if (!track || !blob || blob.size < 60000) return;
      if (!window._fullTrackBlobCache) window._fullTrackBlobCache = new Map();
      while (window._fullTrackBlobCache.size > 18) {
        const firstKey = window._fullTrackBlobCache.keys().next().value;
        if (firstKey) window._fullTrackBlobCache.delete(firstKey);
      }
      const id = String(track.id || '');
      if (id) window._fullTrackBlobCache.set(id, blob);
      if (track.raw_id) window._fullTrackBlobCache.set(`top_${track.raw_id}`, blob);
      if (track.videoId) window._fullTrackBlobCache.set(`yt_${track.videoId}`, blob);
      if (typeof window.normalizeSearchText === 'function') {
        const normKey = `${window.normalizeSearchText(track.title)}__${window.normalizeSearchText(track.artist)}`;
        window._fullTrackBlobCache.set(normKey, blob);
      }
    }

    async preloadFullTrackInBackground(track, options = {}) {
      if (!track) return null;
      const videoIdOnly = String(options && options.videoIdOnly || '').trim();
      const existing = !videoIdOnly ? this._getCachedFullBlobForTrack(track) : null;
      if (existing && existing.size >= 80000) return existing;

      // Por defecto excluir Render en precargas en segundo plano, pero respetarlo cuando se solicita explícitamente
      // (p.ej. respaldo DSP de yt_bridge que pasa allowServer: true o excludeServer: false)
      const excludeServer = (options && (options.allowServer === true || options.excludeServer === false)) ? false : true;
      if (!this._inflightFullPreloads) this._inflightFullPreloads = new Map();
      const baseKey = String(track.id || `${track.title}__${track.artist}`);
      const key = videoIdOnly
        ? `${baseKey}__vid_${videoIdOnly}`
        : (excludeServer ? `${baseKey}__nosrv` : baseKey);
      if (this._inflightFullPreloads.has(key)) {
        return this._inflightFullPreloads.get(key);
      }

      const promise = (async () => {
        try {
          const raceCompetitors = [];

          const rawT = repairSpanishBrokenAccents(track.title || '');
          const rawA = repairSpanishBrokenAccents(track.artist || '');
          const parsedMeta = (typeof window.parseYouTubeMetadataSmart === 'function')
            ? window.parseYouTubeMetadataSmart(rawT, rawA)
            : { coreTitle: rawT, coreArtist: rawA };
          const cleanTitle = repairSpanishBrokenAccents(parsedMeta.coreTitle || rawT);
          const cleanArtist = repairSpanishBrokenAccents(
            (parsedMeta.coreArtist && parsedMeta.coreArtist.toLowerCase() !== 'youtube')
              ? parsedMeta.coreArtist
              : rawA.replace(/^youtube$/i, '').trim()
          );

          // 1. Rama Servidor (/api/v1/audio/extract) con timeout amplio (16s) para permitir extracción en frío de pistas completas
          if (!excludeServer) {
            const serverRaceTask = (async () => {
              const targetTrack = videoIdOnly ? { ...track, videoId: videoIdOnly } : track;
              const extractUrl = this._buildServerExtractStreamUrl(targetTrack);
              const ctrl = new AbortController();
              const tid = setTimeout(() => ctrl.abort(), 16000);
              let resp = null;
              try {
                resp = await fetch(extractUrl, { signal: ctrl.signal });
              } finally {
                clearTimeout(tid);
              }
              if (!resp || !resp.ok) throw new Error('Server extract HTTP ' + (resp ? resp.status : 'err'));
              const cType = String(resp.headers.get('content-type') || '').toLowerCase();
              if (!cType.startsWith('audio/') && !cType.includes('octet-stream')) {
                throw new Error('Invalid audio content-type: ' + cType);
              }
              const matchedVid = resp.headers.get('X-Video-Id');
              if (matchedVid && !track.videoId) {
                track.videoId = decodeURIComponent(matchedVid);
              }
              const durHdr = Number(resp.headers.get('X-Audio-Duration')) || 0;
              if (durHdr > 45) {
                track.durationSec = durHdr;
              }
              const blob = await resp.blob();
              if (!blob || blob.size < 80000) throw new Error('Blob too small');
              return blob;
            })();
            raceCompetitors.push(serverRaceTask);
          }

          // 2. Rama CDN Directo con resolución exacta de Release Tag (3 al 9)
          const directUrl = !videoIdOnly ? this._getDirectFullStreamUrl(track) : '';
          if (directUrl) {
            const directRaceTask = (async () => {
              const ctrl = new AbortController();
              const tid = setTimeout(() => ctrl.abort(), 5000);
              try {
                const r = await fetch(directUrl, { signal: ctrl.signal });
                clearTimeout(tid);
                if (r.ok) {
                  const b = await r.blob();
                  if (b && b.size >= 80000) return b;
                }
              } catch (_) {
                clearTimeout(tid);
              }
              for (const fbTag of ['9', '8', '3']) {
                const fbUrl = this._getDirectFullStreamUrl(track, fbTag);
                if (fbUrl && fbUrl !== directUrl) {
                  const fbCtrl = new AbortController();
                  const fbTid = setTimeout(() => fbCtrl.abort(), 3500);
                  try {
                    const fbRes = await fetch(fbUrl, { signal: fbCtrl.signal });
                    clearTimeout(fbTid);
                    if (fbRes.ok) {
                      const fbBlob = await fbRes.blob();
                      if (fbBlob && fbBlob.size >= 80000) return fbBlob;
                    }
                  } catch (_) {
                    clearTimeout(fbTid);
                  }
                }
              }
              throw new Error('Direct CDN failed');
            })();
            raceCompetitors.push(directRaceTask);
          }

          const explicitYtIdForTrack = videoIdOnly || this._extractTrackYoutubeId(track) || '';
          const expectedTrackDur = Number(track.durationSec || track.duration || 0);

          // 3. Rama SoundCloud Cliente directo (~200ms desde CDN progresivo) con guardia estricta de artista + duración
          if (!videoIdOnly && !directUrl && typeof window.searchSoundCloudFullClient === 'function' && typeof window.downloadSoundCloudFullTrackClient === 'function') {
            const clientScTask = (async () => {
              const scList = await window.searchSoundCloudFullClient(cleanTitle, cleanArtist, 12);
              if (!Array.isArray(scList) || scList.length === 0) throw new Error('No SC candidates');
              const minReqScore = explicitYtIdForTrack ? 92 : 68;
              const maxDurDiff = explicitYtIdForTrack ? 8 : 12;
              for (const cand of scList.slice(0, 3)) {
                if ((cand.authenticityScore || 0) < minReqScore) break;
                const candDur = Number(cand.durationSec || 0);
                if (expectedTrackDur > 45 && candDur > 40 && Math.abs(candDur - expectedTrackDur) > maxDurDiff) continue;
                const scDl = await window.downloadSoundCloudFullTrackClient(cand._scRawTrack || cand.scTrackId);
                if (scDl && scDl.blob && scDl.blob.size >= 100000) {
                  const dlDur = Number(scDl.durationSec || candDur || 0);
                  if (expectedTrackDur > 45 && dlDur > 40 && Math.abs(dlDur - expectedTrackDur) > maxDurDiff) continue;
                  if (dlDur > 45 && (!track.durationSec || track.durationSec < 45)) {
                    track.durationSec = dlDur;
                  }
                  return scDl.blob;
                }
              }
              throw new Error('SC download failed');
            })();
            raceCompetitors.push(clientScTask);
          }

          // 4. Rama YouTube Cliente directo vía Notube (~2.5-5s por Worker CORS)
          if (!directUrl && typeof window.extractYouTubeFullAudioViaNotubeClient === 'function') {
            const clientYtTask = (async () => {
              const vidsToTry = [];
              if (videoIdOnly) {
                vidsToTry.push(videoIdOnly);
              } else {
                const initialVid = this._extractTrackYoutubeId(track);
                if (initialVid) vidsToTry.push(initialVid);
                if (typeof window.searchYouTubeOfficialClient === 'function') {
                  const ytCands = await window.searchYouTubeOfficialClient(
                    cleanTitle,
                    cleanArtist,
                    Number(track.durationSec) || 0
                  ).catch(() => []);
                  if (Array.isArray(ytCands)) {
                    for (const c of ytCands.slice(0, 3)) {
                      if (c && c.videoId && !vidsToTry.includes(c.videoId)) {
                        vidsToTry.push(c.videoId);
                        if (!track.videoId) track.videoId = c.videoId;
                        if (c.durationSec > 45 && (!track.durationSec || track.durationSec < 45)) {
                          track.durationSec = c.durationSec;
                        }
                      }
                    }
                  }
                }
              }
              for (const vid of vidsToTry.slice(0, 2)) {
                const ytRes = await window.extractYouTubeFullAudioViaNotubeClient(vid);
                if (ytRes && ytRes.blob && ytRes.blob.size >= 80000) {
                  return ytRes.blob;
                }
              }
              throw new Error('YT Notube client failed');
            })();
            raceCompetitors.push(clientYtTask);
          }

          // 5. Rama Audius Cliente directo (solo si NO hay videoId explícito de YouTube, evitando sustituciones erróneas)
          if (!videoIdOnly && !explicitYtIdForTrack && !directUrl && typeof window.searchAndDownloadAudiusFullClient === 'function') {
            const clientAudiusTask = (async () => {
              const auRes = await window.searchAndDownloadAudiusFullClient(cleanTitle, cleanArtist, null, null, expectedTrackDur);
              if (auRes && auRes.blob && auRes.blob.size >= 140000) {
                if (auRes.durationSec && auRes.durationSec > 45 && (!track.durationSec || track.durationSec < 45)) {
                  track.durationSec = auRes.durationSec;
                }
                return auRes.blob;
              }
              throw new Error('Audius failed');
            })();
            raceCompetitors.push(clientAudiusTask);
          }

          const winnerBlob = await Promise.any(raceCompetitors);
          if (winnerBlob && winnerBlob.size >= 80000) {
            this._storeFullBlobInGlobalCache(track, winnerBlob);
            return winnerBlob;
          }
        } catch (_) {}
        return null;
      })();

      this._inflightFullPreloads.set(key, promise);
      try {
        return await promise;
      } finally {
        this._inflightFullPreloads.delete(key);
      }
    }

    /**
     * Pre-calienta los metadatos, las letras sincronizadas de Karaoke y el audio completo
     * de las próximas tarjetas del mazo Para Ti para que al deslizar arranquen sin previews de 30s.
     */
    async prewarmUpcomingCards(tracksSlice = []) {
      if (!Array.isArray(tracksSlice) || tracksSlice.length === 0) return;
      const nextCards = tracksSlice.slice(0, 4);

      for (let i = 0; i < nextCards.length; i++) {
        const tr = nextCards[i];
        if (!tr || !tr.id) continue;

        if (this.karaokeService) {
          this.karaokeService.fetchLyricsForTrack(tr, this.getRealDurationSec(tr)).catch(() => {});
        }

        this.graphService.enrichTrackMetadata(tr).then((meta) => {
          const artUrl = (meta && meta.artworkUrl600) || tr.artworkUrl600 || tr.thumbnail || tr.cover_url;
          if (artUrl && /^https?:\/\//i.test(artUrl)) {
            tr.artworkUrl600 = artUrl;
            tr.thumbnail = artUrl;
            tr.cover_url = artUrl;
            const nextImgEl = document.getElementById('crateNextCoverImg');
            if (nextImgEl && window.DiscoverHomeApp && window.DiscoverHomeApp.deck[window.DiscoverHomeApp.deckIndex + 1]?.id === tr.id) {
              nextImgEl.src = artUrl;
            }
          }
        }).catch(() => {});
      }

      const nextTrack0 = nextCards[0];
      if (nextTrack0 && !window.isGameLoadingOrActive && !(window.engine && (window.engine.isRunning || window.engine.isCountingDown))) {
        setTimeout(() => {
          if (window.isGameLoadingOrActive || (window.engine && (window.engine.isRunning || window.engine.isCountingDown))) return;
          this.preloadFullTrackInBackground(nextTrack0).catch(() => {});
        }, 350);
      }
    }

    async play() {
      if (!this.currentTrack) {
        if (this.queue.length > 0) {
          await this.playTrack(this.queue[0]);
        }
        return;
      }
      this._resumeMasterFxIfSuspended();
      if (typeof window.pauseMenuAmbientMusic === 'function') {
        window.pauseMenuAmbientMusic();
      }
      if (this.activeSourceType === 'yt_bridge') {
        if (this._ytBridgePaused) {
          this._ytBridgeStartWallMs = performance.now();
          this._ytBridgePaused = false;
          this._sendYtBridgeCommand('playVideo', []);
          this.isPlayingFlag = true;
          this._syncPlayPauseIcons(true);
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
          }
        }
        return;
      }
      if (this.activeSourceType === 'none' || (!this.fullAudio.src && !this.previewAudio.src)) {
        await this.playTrack(this.currentTrack);
        return;
      }
      const activeEl = this.getActiveAudioElement();
      if (!activeEl) {
        await this.playTrack(this.currentTrack);
        return;
      }
      activeEl.volume = this._getMasterVolume();
      if (activeEl.paused) {
        try {
          await activeEl.play();
          this.isPlayingFlag = true;
          this._syncPlayPauseIcons(true);
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
          }
        } catch (_) {}
      } else {
        this.isPlayingFlag = true;
        this._syncPlayPauseIcons(true);
      }
    }

    pause() {
      if (this.activeSourceType === 'yt_bridge') {
        if (!this._ytBridgePaused) {
          this._ytBridgePaused = true;
          this._ytBridgeBaseSec = this.getCurrentSongTimeSec();
          this._sendYtBridgeCommand('pauseVideo', []);
        }
        this.isPlayingFlag = false;
        this._syncPlayPauseIcons(false);
        if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('pause');
        }
        return;
      }
      const activeEl = this.getActiveAudioElement();
      if (activeEl && !activeEl.paused) {
        try { activeEl.pause(); } catch (_) {}
      }
      if (this.previewAudio && !this.previewAudio.paused) {
        try { this.previewAudio.pause(); } catch (_) {}
      }
      if (this.fullAudio && !this.fullAudio.paused) {
        try { this.fullAudio.pause(); } catch (_) {}
      }
      this.isPlayingFlag = false;
      this._syncPlayPauseIcons(false);
      if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
        window.DiscoverHomeApp.syncActiveVideoclipPlayback('pause');
      }
    }

    togglePlayPause() {
      if (!this.currentTrack) {
        if (this.queue.length > 0) {
          this.playTrack(this.queue[0]);
        }
        return;
      }
      if (this.activeSourceType === 'yt_bridge') {
        if (!this._ytBridgePaused) {
          this.pause();
        } else {
          this.play();
        }
        return;
      }
      if (this.activeSourceType === 'none' || (!this.fullAudio.src && !this.previewAudio.src)) {
        this.playTrack(this.currentTrack);
        return;
      }
      const activeEl = this.getActiveAudioElement();
      if (!activeEl) {
        this.playTrack(this.currentTrack);
        return;
      }

      if (this.isPlaying()) {
        this.pause();
      } else {
        this._resumeMasterFxIfSuspended();
        if (typeof window.pauseMenuAmbientMusic === 'function') {
          window.pauseMenuAmbientMusic();
        }
        activeEl.volume = this._getMasterVolume();
        activeEl.play().then(() => {
          this.isPlayingFlag = true;
          this._syncPlayPauseIcons(true);
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('play');
          }
        }).catch(() => {});
      }
    }

    async seekToRatio(ratio) {
      const clamped = Math.max(0, Math.min(0.995, Number(ratio) || 0));
      const fullDur = this.getTrackFullDurationSec(this.currentTrack);
      const targetSec = clamped * fullDur;
      await this.seekToSeconds(targetSec);
    }

    /**
     * Seek Infalible:
     *  - Resiste rebote a 0:00 durante buffering o Range requests fallidos (_seekGuard + auto-upgrade a Blob local).
     *  - Bloquea ticks antiguos de yt_bridge durante 1.8s y soporta precisión decimal.
     *  - Reanuda reproducción automáticamente si `options.ensurePlay` es true (al tocar una frase del Karaoke).
     *  - Funciona aunque fullAudio aún esté descargando en segundo plano o esté en modo preview.
     */
    async seekToSeconds(targetSec, options = {}) {
      if (!this.currentTrack) return;
      const opts = (options && typeof options === 'object') ? options : {};
      const ensurePlay = Boolean(opts.ensurePlay);
      this._lastSeekWallMs = performance.now();
      const fullDur = this.getTrackFullDurationSec(this.currentTrack);
      const safeTarget = Math.max(0, Math.min(fullDur - 0.5, Number(targetSec) || 0));

      this._seekGuard = { targetSec: safeTarget, untilMs: Date.now() + 2600 };
      this._updatePlayerProgressUI(safeTarget, fullDur);
      this._notifyAndroidMediaPlayback(true, { positionSec: safeTarget, durationSec: fullDur });
      if (this.karaokeService) {
        this.karaokeService.syncTime(safeTarget, { forceScroll: true, immediateLineIdx: opts.lineIdx });
      }

      if (ensurePlay && typeof window.pauseMenuAmbientMusic === 'function') {
        window.pauseMenuAmbientMusic();
      }

      if (this.activeSourceType === 'yt_bridge') {
        this._ytBridgeBaseSec = safeTarget;
        this._ytBridgeStartWallMs = performance.now();
        this._sendYtBridgeCommand('seekTo', [+safeTarget.toFixed(2), true]);
        if (ensurePlay || this._ytBridgePaused) {
          this._ytBridgePaused = false;
          this.isPlayingFlag = true;
          this._syncPlayPauseIcons(true);
          this._sendYtBridgeCommand('playVideo', []);
        }
        if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeTarget);
        }
        return;
      }

      if (
        this.activeSourceType === 'full' &&
        this.fullAudio.src &&
        (!this._currentFullAudioTrackId || this._currentFullAudioTrackId === String(this.currentTrack.id || ''))
      ) {
        const applyFull = () => {
          try {
            const realD = Number(this.fullAudio.duration) || fullDur;
            const bounded = Math.max(0, Math.min(realD - 0.4, safeTarget));
            this.fullAudio.currentTime = bounded;
            if (ensurePlay && this.fullAudio.paused) {
              this.fullAudio.volume = this._getMasterVolume();
              this.fullAudio.play().then(() => {
                this.isPlayingFlag = true;
                this._syncPlayPauseIcons(true);
              }).catch(() => {});
            }
          } catch (_) {}
        };
        if (this.fullAudio.readyState >= 1) {
          applyFull();
        } else {
          this.fullAudio.addEventListener('loadedmetadata', applyFull, { once: true });
        }
        if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeTarget);
        }
        return;
      }

      if (this.fullTrackReady && this.fullAudio.src) {
        this.pendingUserSeekSec = null;
        if (this.isCrossfading) {
          try {
            const realD = Number(this.fullAudio.duration) || fullDur;
            this.fullAudio.currentTime = Math.max(0, Math.min(realD - 0.4, safeTarget));
          } catch (_) {}
          if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
            window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeTarget);
          }
          return;
        }
        await this._performTransparentHandoffToFullTrack(safeTarget, { instant: true });
        return;
      }

      if (this.activeSourceType === 'preview' && this.previewAudio.src) {
        // Aún descargando pista completa -> encolar seek y asegurar extracción en curso
        this.pendingUserSeekSec = safeTarget;
        this.previewBaseOffsetSec = safeTarget;
        this._setLoadingHintVisible(true);
        this.preloadFullTrackInBackground(this.currentTrack).catch(() => {});

        const knownWinStart = Number.isFinite(this._correlatedPreviewStartSec)
          ? this._correlatedPreviewStartSec
          : this.getChorusOffsetSec(this.currentTrack, fullDur);
        const diffFromWin = safeTarget - knownWinStart;
        if (diffFromWin >= 0 && diffFromWin <= 28.5) {
          try {
            this.previewAudio.currentTime = Math.max(0, Math.min(28.8, diffFromWin));
            this.previewBaseOffsetSec = knownWinStart;
            if (ensurePlay && this.previewAudio.paused) {
              this.previewAudio.volume = this._getMasterVolume();
              this.previewAudio.play().then(() => {
                this.isPlayingFlag = true;
                this._syncPlayPauseIcons(true);
              }).catch(() => {});
            }
          } catch (_) {}
        }
        if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
          window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeTarget);
        }
        return;
      }

      // Si la pista actual todavía está iniciando el stream en frío, guardar el destino sin abortar la descarga en curso
      if (this.isLoadingTrack && this.activeSourceType === 'none') {
        this.pendingUserSeekSec = safeTarget;
        return;
      }

      // Si no estaba activo ningún canal aún para esta pista, iniciar la pista actual en el segundo elegido
      await this.playTrack(this.currentTrack, { startOffsetSec: safeTarget, syncQueue: false });
      if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.syncActiveVideoclipPlayback === 'function') {
        window.DiscoverHomeApp.syncActiveVideoclipPlayback('seek', safeTarget);
      }
    }

    _setLoadingHintVisible(visible) {
      const hint = document.getElementById('miniPlayerLoadingHint');
      if (hint) {
        hint.classList.toggle('hidden', !visible);
      }
    }

    _updateChorusMarkersUI(chorusSec, fullDur) {
      const pct = Math.max(8, Math.min(85, (chorusSec / Math.max(1, fullDur)) * 100)).toFixed(1) + '%';
      const miniMarker = document.getElementById('miniPlayerChorusMarker');
      if (miniMarker) miniMarker.style.left = pct;
      const npMarker = document.getElementById('npChorusMarkerTick');
      if (npMarker) npMarker.style.left = pct;
    }

    /**
     * Cierra el mini-reproductor al deslizarlo hacia abajo y detiene la reproducción
     */
    closeMiniPlayerAndStop() {
      this._stopBothChannelsImmediate({ stopNativeService: true });
      this.isLoadingTrack = false;
      this.pendingUserSeekSec = null;
      this._seekGuard = null;
      this._setLoadingHintVisible(false);
      const miniEl = document.getElementById('spotifyMiniPlayer');
      if (miniEl) {
        miniEl.style.transform = '';
        miniEl.classList.add('hidden-player');
      }
      const modalEl = document.getElementById('nowPlayingTurntableModal');
      if (modalEl) modalEl.classList.remove('open');
    }

    _initMiniPlayerSwipeDownGesture() {
      const attach = () => {
        const miniEl = document.getElementById('spotifyMiniPlayer');
        if (miniEl && !miniEl._swipeDownBound) {
          miniEl._swipeDownBound = true;

          let startY = 0;
          let startX = 0;
          let deltaY = 0;
          let tracking = false;
          let startedOnHandle = false;

          miniEl.addEventListener('pointerdown', (e) => {
            const onHandle = Boolean(e.target.closest('.mini-player-swipe-handle'));
            if (!onHandle && (e.target.closest('input[type="range"]') || e.target.closest('button'))) return;
            tracking = true;
            startedOnHandle = onHandle;
            startY = e.clientY ?? 0;
            startX = e.clientX ?? 0;
            deltaY = 0;
            miniEl.classList.add('swiping-down');
          });

          window.addEventListener('pointermove', (e) => {
            if (!tracking) return;
            const dy = (e.clientY ?? startY) - startY;
            const dx = Math.abs((e.clientX ?? startX) - startX);
            if (Math.abs(dy) > 4 && Math.abs(dy) > dx) {
              deltaY = dy;
              const clampedY = Math.max(-75, Math.min(110, dy));
              miniEl.style.transform = `translate3d(-50%, ${clampedY.toFixed(0)}px, 0)`;
            }
          }, { passive: true });

          const finishSwipe = () => {
            if (!tracking) return;
            tracking = false;
            miniEl.classList.remove('swiping-down');
            if (deltaY > 32) {
              this.closeMiniPlayerAndStop();
            } else if (deltaY < -20 || (startedOnHandle && Math.abs(deltaY) < 6)) {
              miniEl.style.transform = '';
              if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.openNowPlayingModal === 'function') {
                window.DiscoverHomeApp.openNowPlayingModal('vinyl');
              }
            } else {
              miniEl.style.transform = '';
            }
            deltaY = 0;
            startedOnHandle = false;
          };

          window.addEventListener('pointerup', finishSwipe);
          window.addEventListener('pointercancel', finishSwipe);
        }

        // Gestos de deslizar en la barrita blanca del desplegable de Opciones (#spotifyTrackOptionsSheet)
        const optModal = document.getElementById('spotifyTrackOptionsSheet');
        const optCard = optModal ? optModal.querySelector('.sp-options-sheet-card') : null;
        if (optModal && optCard && !optCard._swipeSheetBound) {
          optCard._swipeSheetBound = true;
          let oStartY = 0;
          let oDeltaY = 0;
          let oTracking = false;
          let oStartedOnHandle = false;

          optCard.addEventListener('pointerdown', (e) => {
            const onHandle = Boolean(e.target.closest('.sp-options-sheet-handle') || e.target.closest('.sp-options-sheet-header'));
            const actionsList = document.getElementById('spOptSheetActionsList');
            const atTop = !actionsList || actionsList.scrollTop <= 2;
            if (!onHandle && !atTop) return;
            if (!onHandle && e.target.closest('button')) return;
            oTracking = true;
            oStartedOnHandle = onHandle;
            oStartY = e.clientY ?? 0;
            oDeltaY = 0;
            optCard.style.transition = 'none';
          });

          window.addEventListener('pointermove', (e) => {
            if (!oTracking) return;
            const dy = (e.clientY ?? oStartY) - oStartY;
            if (dy > 4) {
              oDeltaY = dy;
              optCard.style.transform = `translate3d(0, ${Math.min(360, dy).toFixed(0)}px, 0)`;
            }
          }, { passive: true });

          const finishOptSwipe = () => {
            if (!oTracking) return;
            oTracking = false;
            optCard.style.transition = 'transform 0.22s ease';
            if (oDeltaY > 36 || (oStartedOnHandle && Math.abs(oDeltaY) < 6)) {
              optCard.style.transform = '';
              if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.closeTrackOptionsSheet === 'function') {
                window.DiscoverHomeApp.closeTrackOptionsSheet();
              }
            } else {
              optCard.style.transform = '';
            }
            oDeltaY = 0;
            oStartedOnHandle = false;
          };

          window.addEventListener('pointerup', finishOptSwipe);
          window.addEventListener('pointercancel', finishOptSwipe);
        }

        // Gestos de deslizar hacia abajo en el reproductor grande (#nowPlayingTurntableModal)
        const npModal = document.getElementById('nowPlayingTurntableModal');
        const npHeader = npModal ? npModal.querySelector('.now-playing-header') : null;
        if (npModal && npHeader && !npHeader._swipeCloseBound) {
          npHeader._swipeCloseBound = true;
          let npStartY = 0;
          let npDeltaY = 0;
          let npTracking = false;

          npHeader.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            npTracking = true;
            npStartY = e.clientY ?? 0;
            npDeltaY = 0;
            npModal.style.transition = 'none';
          });

          window.addEventListener('pointermove', (e) => {
            if (!npTracking) return;
            const dy = (e.clientY ?? npStartY) - npStartY;
            if (dy > 5) {
              npDeltaY = dy;
              npModal.style.transform = `translate3d(0, ${Math.min(400, dy).toFixed(0)}px, 0)`;
            }
          }, { passive: true });

          const finishNpSwipe = () => {
            if (!npTracking) return;
            npTracking = false;
            npModal.style.transition = '';
            npModal.style.transform = '';
            if (npDeltaY > 42 && window.DiscoverHomeApp && typeof window.DiscoverHomeApp.closeNowPlayingModal === 'function') {
              window.DiscoverHomeApp.closeNowPlayingModal();
            }
            npDeltaY = 0;
          };

          window.addEventListener('pointerup', finishNpSwipe);
          window.addEventListener('pointercancel', finishNpSwipe);
        }
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', attach);
      } else {
        setTimeout(attach, 50);
      }
    }

    nextTrack(opts = {}) {
      if (this.queue.length === 0) return;
      if (this.smartShuffleEnabled && this.queue.length > 2) {
        const candidates = this.queue.filter((_, idx) => idx !== this.queueIndex);
        candidates.sort((a, b) => this.dnaEngine.scoreTrackForRecommendation(b) - this.dnaEngine.scoreTrackForRecommendation(a));
        const picked = candidates[0] || this.queue[(this.queueIndex + 1) % this.queue.length];
        this.queueIndex = this.queue.indexOf(picked);
      } else {
        this.queueIndex = (this.queueIndex + 1) % this.queue.length;
      }
      const next = this.queue[this.queueIndex];
      if (next) {
        this.playTrack(next, { syncQueue: false, fadeInMs: opts.fadeInMs || 260 });
        this._renderQueueListInModal();
      }
    }

    prevTrack() {
      if (this.queue.length === 0) return;
      if (this.getCurrentSongTimeSec() > 6) {
        this.seekToSeconds(0);
        return;
      }
      this.queueIndex = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
      const prev = this.queue[this.queueIndex];
      if (prev) {
        this.playTrack(prev, { syncQueue: false });
        this._renderQueueListInModal();
      }
    }

    enqueueTrack(track, playImmediately = false) {
      if (!track) return;
      const existsIdx = this.queue.findIndex(t => t && String(t.id) === String(track.id));
      if (existsIdx === -1) {
        this.queue.push(track);
      }
      if (playImmediately || !this.currentTrack) {
        this.queueIndex = existsIdx !== -1 ? existsIdx : this.queue.length - 1;
        this.playTrack(track, { syncQueue: false });
      }
      this._renderQueueListInModal();
    }

    playNextTrack(track) {
      if (!track) return;
      if (!this.currentTrack || this.queue.length === 0) {
        this.enqueueTrack(track, true);
        return;
      }
      const existingIdx = this.queue.findIndex(t => t && String(t.id) === String(track.id));
      if (existingIdx === this.queueIndex) return;
      if (existingIdx !== -1) {
        this.queue.splice(existingIdx, 1);
        if (existingIdx < this.queueIndex) this.queueIndex = Math.max(0, this.queueIndex - 1);
      }
      const insertAt = Math.min(this.queue.length, this.queueIndex + 1);
      this.queue.splice(insertAt, 0, track);
      this._renderQueueListInModal();
    }

    moveQueueItem(idx, delta) {
      const target = idx + delta;
      if (idx < 0 || idx >= this.queue.length || target < 0 || target >= this.queue.length) return;
      const [moved] = this.queue.splice(idx, 1);
      this.queue.splice(target, 0, moved);
      if (this.queueIndex === idx) this.queueIndex = target;
      else if (this.queueIndex === target) this.queueIndex = idx;
      this._renderQueueListInModal();
    }

    clearUpcomingQueue() {
      if (this.queue.length <= 1) return;
      const cur = this.queue[this.queueIndex] || this.currentTrack;
      this.queue = cur ? [cur] : [];
      this.queueIndex = cur ? 0 : -1;
      this._renderQueueListInModal();
    }

    loadQueueAndPlay(tracksArray, startIndex = 0, contextLabel = '') {
      if (!Array.isArray(tracksArray) || tracksArray.length === 0) return;
      this.queue = [...tracksArray];
      this.queueIndex = Math.max(0, Math.min(tracksArray.length - 1, startIndex));
      const first = this.queue[this.queueIndex];
      this.playTrack(first, { syncQueue: false });
      this.warmTracks(this.queue.slice(this.queueIndex + 1, this.queueIndex + 9));
      this.prewarmUpcomingCards(this.queue.slice(this.queueIndex + 1, this.queueIndex + 5));
      this._renderQueueListInModal();
      if (contextLabel && typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(`Reproduciendo: ${contextLabel}`);
      }
    }

    pauseForGameplayWithFade() {
      this.wasPlayingBeforeGame = this.isPlaying();
      // Cancelar cualquier carrera DSP / descarga de blob / worker Whisper ONNX del reproductor para liberar 100% CPU en partida
      this._playRequestId = (this._playRequestId || 0) + 1;
      if (this.karaokeService) {
        this.karaokeService._whisperJobToken = (this.karaokeService._whisperJobToken || 0) + 1;
        if (typeof this.karaokeService._cancelWhisperWorkerTasks === 'function') {
          try { this.karaokeService._cancelWhisperWorkerTasks(); } catch (_) {}
        }
        if (typeof this.karaokeService._stopRafLoop === 'function') {
          try { this.karaokeService._stopRafLoop(); } catch (_) {}
        }
      }
      if (this.listenTimerInterval) {
        clearInterval(this.listenTimerInterval);
        this.listenTimerInterval = null;
      }
      const miniEl = document.getElementById('spotifyMiniPlayer');
      if (miniEl) miniEl.classList.add('hidden-player');
      const modalEl = document.getElementById('nowPlayingTurntableModal');
      if (modalEl) modalEl.classList.remove('open');
      const clipBox = document.getElementById('npVideoclipIframeBox');
      if (clipBox) clipBox.innerHTML = '';
      this._stopBothChannelsImmediate({ stopNativeService: true });
    }

    restoreAfterGameplay() {
      if (!this.currentTrack) return;
      const miniEl = document.getElementById('spotifyMiniPlayer');
      if (miniEl) miniEl.classList.remove('hidden-player');

      if (this.wasPlayingBeforeGame && !window.isEditorTabOpen && !window.isCasinoActive) {
        this.wasPlayingBeforeGame = false;
        const activeEl = this.getActiveAudioElement();
        if (activeEl) {
          this._resumeMasterFxIfSuspended();
          if (typeof window.pauseMenuAmbientMusic === 'function') {
            window.pauseMenuAmbientMusic();
          }
          const targetVol = this._getMasterVolume();
          activeEl.volume = 0.02;
          activeEl.play().then(() => {
            this.isPlayingFlag = true;
            this._syncPlayPauseIcons(true);
            let step = 0;
            const t = setInterval(() => {
              step++;
              activeEl.volume = Math.min(1, targetVol * (step / 10));
              if (step >= 10) clearInterval(t);
            }, 30);
          }).catch(() => {});
        }
      }
    }

    _stopBothChannelsImmediate(opts = {}) {
      if (this._activeServerRaceCtrl) {
        try { this._activeServerRaceCtrl.abort(); } catch (_) {}
        this._activeServerRaceCtrl = null;
      }
      try { this.previewAudio.pause(); } catch (_) {}
      try { this.fullAudio.pause(); } catch (_) {}
      this._stopYtAudioBridge();
      this.isPlayingFlag = false;
      const stopNative = Boolean(opts && opts.stopNativeService);
      const keepAlive = Boolean(opts && opts.keepNativeSessionAlive);
      if (stopNative) {
        this._stopAndroidBackgroundPlayback();
      }
      this._syncPlayPauseIcons(false, { skipNativeSync: keepAlive || stopNative });
    }

    _initMediaSession() {
      if (!('mediaSession' in navigator)) return;
      try {
        navigator.mediaSession.setActionHandler('play', () => this.play());
        navigator.mediaSession.setActionHandler('pause', () => this.pause());
        navigator.mediaSession.setActionHandler('stop', () => this.pause());
        navigator.mediaSession.setActionHandler('previoustrack', () => this.prevTrack());
        navigator.mediaSession.setActionHandler('nexttrack', () => this.nextTrack());
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (details && Number.isFinite(details.seekTime)) {
            this.seekToSeconds(details.seekTime);
          }
        });
      } catch (_) {}
    }

    _updateMediaSessionMetadata(track) {
      if (!track) return;
      if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        try {
          const cover = getBestTrackCover(track);
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title || 'Piano Community',
            artist: track.artist || 'Piano Community',
            album: track.album || 'Piano Community',
            artwork: [
              { src: cover, sizes: '300x300', type: 'image/jpeg' },
              { src: cover, sizes: '600x600', type: 'image/jpeg' }
            ]
          });
        } catch (_) {}
      }
      this._notifyAndroidMediaPlayback(true, {
        track,
        playing: Boolean(this.isPlayingFlag || this.isLoadingTrack)
      });
    }

    _updateMediaSessionPosition(cur, dur) {
      if (!Number.isFinite(dur) || dur <= 0) return;
      if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
        try {
          navigator.mediaSession.setPositionState({
            duration: Math.max(1, dur),
            playbackRate: this.playbackRate || 1.0,
            position: Math.max(0, Math.min(dur, cur))
          });
        } catch (_) {}
      }
      this._notifyAndroidMediaPlayback(false, { positionSec: cur, durationSec: dur });
    }

    _notifyAndroidMediaPlayback(force = false, overrides = {}) {
      const ov = (overrides && typeof overrides === 'object') ? overrides : {};
      const track = ov.track || this.currentTrack || null;
      const effectivePlaying = (typeof ov.playing === 'boolean')
        ? ov.playing
        : Boolean(this.isPlayingFlag || this.isPlaying());
      try {
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = effectivePlaying ? 'playing' : 'paused';
        }
      } catch (_) {}

      const nativeBridge = (typeof window !== 'undefined' && window.AndroidNative) ? window.AndroidNative : null;
      if (!nativeBridge || typeof nativeBridge.updateMediaPlaybackState !== 'function') return;

      const title = String((track && track.title) || 'Piano Community').trim() || 'Piano Community';
      const artist = String((track && track.artist) || 'Piano Community').trim() || 'Piano Community';
      const album = String((track && track.album) || 'Piano Community').trim() || 'Piano Community';
      const durSec = Number.isFinite(Number(ov.durationSec))
        ? Number(ov.durationSec)
        : (track ? this.getTrackFullDurationSec(track) : 0);
      const posSec = Number.isFinite(Number(ov.positionSec))
        ? Number(ov.positionSec)
        : this.getCurrentSongTimeSec();
      const durMs = Math.max(0, Math.round((Number(durSec) || 0) * 1000));
      const posMs = Math.max(0, Math.round((Number(posSec) || 0) * 1000));

      const stateKey = `${effectivePlaying ? 1 : 0}|${title}|${artist}|${durMs}`;
      const now = Date.now();
      if (!force && stateKey === this._lastAndroidMediaStateKey && (now - (this._lastAndroidMediaPushMs || 0)) < 4000) {
        return;
      }
      this._lastAndroidMediaPushMs = now;
      this._lastAndroidMediaStateKey = stateKey;

      try {
        nativeBridge.updateMediaPlaybackState(Boolean(effectivePlaying), title, artist, album, durMs, posMs);
      } catch (_) {}
    }

    _stopAndroidBackgroundPlayback() {
      this._lastAndroidMediaStateKey = '';
      this._lastAndroidMediaPushMs = 0;
      try {
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'none';
        }
      } catch (_) {}
      try {
        if (typeof window !== 'undefined' && window.AndroidNative && typeof window.AndroidNative.stopBackgroundPlayback === 'function') {
          window.AndroidNative.stopBackgroundPlayback();
        }
      } catch (_) {}
    }

    _formatTime(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(s / 60);
      const r = String(s % 60).padStart(2, '0');
      return `${m}:${r}`;
    }

    _updatePlayerMetadataUI(track) {
      if (!track) return;
      const miniEl = document.getElementById('spotifyMiniPlayer');
      if (miniEl && !window.isGameLoadingOrActive) {
        miniEl.style.transform = '';
        miniEl.classList.remove('hidden-player');
      }

      const cover = getBestTrackCover(track);
      const isFav = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(track.id)) ||
                    this.dnaEngine.likes.has(String(track.id));

      const miniCover = document.getElementById('miniPlayerCoverImg');
      if (miniCover) miniCover.src = cover;
      const miniTitle = document.getElementById('miniPlayerTitle');
      if (miniTitle) miniTitle.textContent = track.title || 'Canción';
      const miniArtist = document.getElementById('miniPlayerArtist');
      if (miniArtist) miniArtist.textContent = track.artist || 'Artista';
      const miniLikeBtn = document.getElementById('miniPlayerLikeBtn');
      if (miniLikeBtn) {
        miniLikeBtn.innerHTML = isFav ? SVG_ICONS.heartFilled : SVG_ICONS.heartOutline;
        miniLikeBtn.classList.toggle('liked', isFav);
      }

      const npCover = document.getElementById('npTurntableCoverImg');
      if (npCover) npCover.src = cover;
      const npTitle = document.getElementById('npTrackTitle') || document.getElementById('npTurntableTitle');
      if (npTitle) npTitle.textContent = track.title || 'Canción';
      const npArtist = document.getElementById('npTrackArtist') || document.getElementById('npTurntableArtist');
      if (npArtist) npArtist.textContent = track.artist || 'Artista';
      const npLikeBtn = document.getElementById('npLikeBtn');
      if (npLikeBtn) {
        npLikeBtn.innerHTML = isFav ? SVG_ICONS.heartFilled : SVG_ICONS.heartOutline;
        npLikeBtn.classList.toggle('liked', isFav);
      }

      if (window.DiscoverHomeApp && typeof window.DiscoverHomeApp.refreshNowPlayingDiscoveryIfOpen === 'function') {
        window.DiscoverHomeApp.refreshNowPlayingDiscoveryIfOpen(track);
      }
    }

    _updatePlayerProgressUI(curSec, durSec) {
      const safeDur = Math.max(1, Number(durSec) || 195);
      const ratio = Math.max(0, Math.min(1, curSec / safeDur));
      const pct = (ratio * 100).toFixed(1) + '%';

      const miniFill = document.getElementById('miniPlayerProgressFill');
      if (miniFill) miniFill.style.width = pct;
      const miniSlider = document.getElementById('miniPlayerScrubSlider');
      if (miniSlider && !miniSlider._isDragging) miniSlider.value = String((ratio * 100).toFixed(1));
      const miniCur = document.getElementById('miniPlayerCurTime');
      if (miniCur) miniCur.textContent = this._formatTime(curSec);
      const miniTot = document.getElementById('miniPlayerTotTime');
      if (miniTot) miniTot.textContent = this._formatTime(safeDur);

      const npFill = document.getElementById('npTurntableProgressFill');
      if (npFill) npFill.style.width = pct;
      const npSlider = document.getElementById('npTurntableScrubSlider');
      if (npSlider && !npSlider._isDragging) npSlider.value = String((ratio * 100).toFixed(1));
      const npCur = document.getElementById('npCurrentTimeText') || document.getElementById('npTurntableCurTime');
      if (npCur) npCur.textContent = this._formatTime(curSec);
      const npDur = document.getElementById('npDurationTimeText') || document.getElementById('npTurntableTotTime');
      if (npDur) npDur.textContent = this._formatTime(safeDur);
    }

    _syncPlayPauseIcons(playing, opts = {}) {
      const npVinyl = document.getElementById('npTurntableVinylDisc');
      if (npVinyl) npVinyl.classList.toggle('spinning', playing);
      const crateVinyl = document.getElementById('crateMainVinylDisc');
      if (crateVinyl) crateVinyl.classList.toggle('spinning', playing);

      const miniBtn = document.getElementById('miniPlayerPlayPauseBtn');
      if (miniBtn) miniBtn.innerHTML = playing ? SVG_ICONS.pause : SVG_ICONS.play;

      const npBtn = document.getElementById('npPlayPauseMainBtn') || document.getElementById('npTurntablePlayPauseBtn');
      if (npBtn) npBtn.innerHTML = playing ? SVG_ICONS.pauseLarge : SVG_ICONS.playLarge;

      if (!(opts && opts.skipNativeSync)) {
        this._notifyAndroidMediaPlayback(true, { playing: Boolean(playing) });
      }
    }

    _renderQueueListInModal() {
      const cont = document.getElementById('npQueueListContainer');
      const countBadge = document.getElementById('npQueueCountBadge');
      const dockCountBadge = document.getElementById('npDockQueueCount');
      const total = this.queue.length;
      if (countBadge) countBadge.textContent = String(total);
      if (dockCountBadge) {
        dockCountBadge.textContent = String(total);
        dockCountBadge.classList.toggle('hidden', total <= 0);
      }
      if (!cont) return;

      if (total === 0) {
        cont.innerHTML = `<div class="p-3 text-center text-xs text-gray-400">La cola está vacía. Añade canciones desde el menú ⋯</div>`;
        return;
      }

      const slice = this.queue.slice(0, 45);
      cont.innerHTML = slice.map((tr, idx) => {
        const isCurrent = idx === this.queueIndex;
        const thumb = getBestTrackCover(tr);
        const canUp = idx > 0;
        const canDown = idx < slice.length - 1;
        return `
          <div onclick="window.DiscoverHomeApp.playQueueIndex(${idx})" class="np-queue-item-row ${isCurrent ? 'is-current' : ''}">
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <div class="relative flex-shrink-0">
                <img src="${thumb}" onerror="this.src='./app_logo.png'" class="w-9 h-9 rounded-lg object-cover" alt="">
                ${isCurrent ? `<span class="np-queue-now-dot" title="Sonando ahora"></span>` : ''}
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-bold ${isCurrent ? 'text-[#f3d791]' : 'text-white'} truncate">${escapeHtmlSafe(tr.title || 'Canción')}</p>
                <p class="text-[11px] text-gray-400 truncate">${isCurrent ? 'Sonando ahora · ' : ''}${escapeHtmlSafe(tr.artist || 'Artista')}</p>
              </div>
            </div>
            <div class="flex items-center gap-0.5 flex-shrink-0" onclick="event.stopPropagation();">
              ${!isCurrent ? `
                <button type="button" ${canUp ? '' : 'disabled'} onclick="window.DiscoverHomeApp.moveQueueItem(${idx}, -1)" class="np-queue-mini-btn ${canUp ? '' : 'opacity-25'}" title="Subir en la cola">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><polyline points="18 15 12 9 6 15"/></svg>
                </button>
                <button type="button" ${canDown ? '' : 'disabled'} onclick="window.DiscoverHomeApp.moveQueueItem(${idx}, 1)" class="np-queue-mini-btn ${canDown ? '' : 'opacity-25'}" title="Bajar en la cola">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              ` : ''}
              <button type="button" onclick="window.DiscoverHomeApp.removeTrackFromQueue(${idx})" class="np-queue-mini-btn hover:text-rose-300" title="Quitar de la cola">
                ${SVG_ICONS.closeSmall}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // =========================================================================
  // ICONOS SVG ESTILIZADOS (CERO EMOJIS EN TODA LA INTERFAZ)
  // =========================================================================
  const SVG_ICONS = {
    close: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    closeSmall: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    piano: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><line x1="8" y1="4" x2="8" y2="14"/><line x1="12" y1="4" x2="12" y2="14"/><line x1="16" y1="4" x2="16" y2="14"/><line x1="6" y1="14" x2="6" y2="20"/><line x1="10" y1="14" x2="10" y2="20"/><line x1="14" y1="14" x2="14" y2="20"/><line x1="18" y1="14" x2="18" y2="20"/></svg>`,
    pianoSmall: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><line x1="8" y1="4" x2="8" y2="14"/><line x1="12" y1="4" x2="12" y2="14"/><line x1="16" y1="4" x2="16" y2="14"/><line x1="6" y1="14" x2="6" y2="20"/><line x1="10" y1="14" x2="10" y2="20"/><line x1="14" y1="14" x2="14" y2="20"/><line x1="18" y1="14" x2="18" y2="20"/></svg>`,
    heartOutline: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
    heartFilled: `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
    plus: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    check: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    sparkles: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>`,
    play: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
    pause: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
    playLarge: `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
    pauseLarge: `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
    radio: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>`
  };

  function hasRealHttpCover(track) {
    if (!track) return false;
    const raw = String(track.artworkUrl600 || track.cover_url || track.thumbnail || '').trim();
    if (!/^https?:\/\//i.test(raw)) return false;
    // Las miniaturas de YouTube (i.ytimg.com) pueden ser placeholders grises 120x90 o recortes 16:9;
    // devolvemos false si aún no tiene artworkUrl600 oficial de iTunes/Deezer para que se enriquezca automáticamente.
    if (/i\.ytimg\.com/i.test(raw) && !track.artworkUrl600) return false;
    return true;
  }

  function getBestTrackCover(track) {
    if (!track) return './app_logo.png';
    for (const candidate of [track.artworkUrl600, track.cover_url, track.thumbnail]) {
      const s = String(candidate || '').trim();
      if (/^https?:\/\//i.test(s)) {
        return s.replace(/100x100bb/g, '600x600bb').replace(/300x300bb/g, '600x600bb');
      }
    }
    if (typeof window.getSongCoverFallback === 'function') {
      return window.getSongCoverFallback(track.title, track.artist);
    }
    return './app_logo.png';
  }

  function escapeHtmlSafe(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function playVinylNeedleScratchSound() {
    try {
      const ctx = (typeof window.getSharedSfxAudioContext === 'function')
        ? window.getSharedSfxAudioContext()
        : (() => {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!window._crateScratchAudioCtx) {
              window._crateScratchAudioCtx = new AudioCtx({ latencyHint: 'playback' });
              if (typeof window.registerAudioContext === 'function') {
                window.registerAudioContext(window._crateScratchAudioCtx);
              }
            }
            return window._crateScratchAudioCtx;
          })();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const duration = 0.12;
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.sin((i / bufferSize) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env * 0.22;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + duration);
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch (_) {}
  }

  function triggerGoldenVinylFlyAnimation(coverUrl) {
    try {
      const cardEl = document.getElementById('crateActiveSwipeCard');
      const libTabEl = document.getElementById('tabLibraryBtn');
      if (!cardEl || !libTabEl) return;

      const startRect = cardEl.getBoundingClientRect();
      const endRect = libTabEl.getBoundingClientRect();

      const flyer = document.createElement('div');
      flyer.className = 'flying-golden-vinyl';
      flyer.style.left = `${startRect.left + startRect.width / 2 - 28}px`;
      flyer.style.top = `${startRect.top + 80}px`;
      flyer.style.backgroundImage = `url('${(coverUrl || './app_logo.png').replace(/'/g, "\\'")}')`;
      document.body.appendChild(flyer);

      requestAnimationFrame(() => {
        const dx = (endRect.left + endRect.width / 2) - (startRect.left + startRect.width / 2);
        const dy = (endRect.top + endRect.height / 2) - (startRect.top + 80);
        flyer.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.25) rotate(540deg)`;
        flyer.style.opacity = '0.15';
      });

      setTimeout(() => {
        if (flyer.parentNode) flyer.parentNode.removeChild(flyer);
        libTabEl.classList.add('ring-2', 'ring-amber-300');
        setTimeout(() => libTabEl.classList.remove('ring-2', 'ring-amber-300'), 420);
      }, 700);
    } catch (_) {}
  }

  // =========================================================================
  // CONTROLADOR PRINCIPAL DE DESCUBRIR (HOME): SWIPE DECK + CARRUSELES + PLAYER
  // =========================================================================
  const graphService = new ExternalMusicGraphService();
  const dnaEngine = new AnalogDNAEngine(graphService);
  const karaokeService = new KaraokeLyricsService();
  const karaokeVoiceSyncEngine = new KaraokeVoiceSyncEngine(karaokeService);
  const dualStreamEngine = new DualStreamAudioEngine(graphService, dnaEngine, karaokeService);
  karaokeService.attachVoiceSyncEngine(karaokeVoiceSyncEngine);
  karaokeVoiceSyncEngine.attachAudioEngine(dualStreamEngine);

  window.ExternalMusicGraphService = graphService;
  window.AnalogDNAEngine = dnaEngine;
  window.UserMusicDNA = dnaEngine;
  window.KaraokeLyricsService = karaokeService;
  window.UniversalKaraokeService = karaokeService;
  window.KaraokeVoiceSyncEngine = karaokeVoiceSyncEngine;
  window.DualStreamAudioEngine = dualStreamEngine;
  window.dualStreamEngine = dualStreamEngine;

  window.onNativeMediaAction = function onNativeMediaAction(rawAction) {
    try {
      const action = String(rawAction || '').trim();
      if (!action) return;
      if (action === 'play') {
        dualStreamEngine.play();
      } else if (action === 'pause') {
        dualStreamEngine.pause();
      } else if (action === 'toggle') {
        dualStreamEngine.togglePlayPause();
      } else if (action === 'next') {
        dualStreamEngine.nextTrack();
      } else if (action === 'prev') {
        dualStreamEngine.prevTrack();
      } else if (action === 'stop') {
        dualStreamEngine.pause();
      } else if (action === 'duck') {
        dualStreamEngine._applyDuckingState(true);
      } else if (action === 'unduck') {
        dualStreamEngine._applyDuckingState(false);
      } else if (action.startsWith('seek:')) {
        const ms = Number(action.slice(5));
        if (Number.isFinite(ms) && ms >= 0) {
          dualStreamEngine.seekToSeconds(ms / 1000);
        }
      }
    } catch (_) {}
  };

  const DiscoverHomeApp = {
    deck: [],
    deckIndex: 0,
    viewMode: 'cards',
    mediumMode: 'vinyl',
    isInitialized: false,
    autoPlayCrateOnSwipe: true,
    crateVideoclipMode: false,
    targetPlaylistId: null,
    targetPlaylistObj: null,
    _cleanupCardGestureListeners: null,
    _openedSheetTracks: [],
    _openedSheetTitle: '',
    _openedSheetPlaylistId: null,
    _dynamicPlaylistCarouselsMap: {},
    _cachedCandidatePool: null,
    _cachedPoolTimestamp: 0,
    _videoIdCache: new Map(),
    _activeOptionsTrack: null,
    _activeOptionsContext: null,

    init() {
      if (this.isInitialized) {
        this.refreshCarousels();
        const input = document.getElementById('discoverPlaylistSearchInput');
        if (!input || !input.value.trim()) {
          this.renderLiveTopPlaylistsGrid();
        }
        return;
      }
      this.isInitialized = true;
      this._syncDialsUI();
      this.rebuildCrateDeck(false);
      // Diferir carruseles secundarios tras el primer pintado para arranque instantáneo y fluido
      requestAnimationFrame(() => {
        this.refreshCarousels();
        dualStreamEngine._syncRepeatButtonUI();
        const deferIdle = typeof window.requestIdleCallback === 'function'
          ? (cb) => window.requestIdleCallback(cb, { timeout: 600 })
          : (cb) => setTimeout(cb, 80);
        deferIdle(() => {
          this.renderLiveTopPlaylistsGrid();
          if (window.SpotifySuite && typeof window.SpotifySuite.init === 'function') {
            window.SpotifySuite.init();
          }
        });
      });
    },

    isTrackAlreadyInList(candidateTrack, list = []) {
      if (!candidateTrack || !Array.isArray(list) || list.length === 0) return false;
      const idxObj = buildTrackListLookupIndex(list);
      const id = String(candidateTrack.id || '').trim();
      if (id && idxObj.ids.has(id)) return true;
      const vid = String(candidateTrack.videoId || '').trim();
      if (vid && idxObj.vids.has(vid)) return true;
      const sig = getCanonicalSongSignature(candidateTrack.title, candidateTrack.artist, candidateTrack);
      if (sig && idxObj.sigs.has(sig)) return true;
      const nt = candidateTrack._normTitle !== undefined ? candidateTrack._normTitle : normalizeSongPart(candidateTrack.title, false);
      const na = candidateTrack._normArtist !== undefined ? candidateTrack._normArtist : normalizeSongPart(candidateTrack.artist, true);
      if (nt && idxObj.titles.has(nt) && (!na || idxObj.artists.has(na))) return true;
      return false;
    },

    getAllCandidatePool(forceRefresh = false) {
      const now = Date.now();
      if (!forceRefresh && Array.isArray(this._cachedCandidatePool) && this._cachedCandidatePool.length > 0 && (now - this._cachedPoolTimestamp < 60000)) {
        return this._cachedCandidatePool;
      }

      const pool = [];
      const seenIds = new Set();
      const seenCanonical = new Set();

      const addTrack = (item) => {
        if (!item || !item.title) return;
        item.title = repairSpanishBrokenAccents(item.title);
        item.artist = repairSpanishBrokenAccents(item.artist || 'Artista');
        const id = String(item.id || '');
        if (!id || seenIds.has(id)) return;
        const sig = getCanonicalSongSignature(item.title, item.artist);
        if (sig && seenCanonical.has(sig)) return;
        seenIds.add(id);
        if (sig) seenCanonical.add(sig);
        if (hasRealHttpCover(item)) {
          const best = getBestTrackCover(item);
          item.artworkUrl600 = best;
          item.thumbnail = best;
          item.cover_url = best;
        }
        dnaEngine.encodeTrackVector(item);
        pool.push(item);
      };

      if (typeof window.getFormattedTopSongsCatalog === 'function') {
        const topList = window.getFormattedTopSongsCatalog() || [];
        for (const s of topList) addTrack({ ...s });
      }

      if (typeof CURATED_PLAYLIST_DATABASE === 'object' && CURATED_PLAYLIST_DATABASE) {
        for (const [, plData] of Object.entries(CURATED_PLAYLIST_DATABASE)) {
          for (const tr of (plData.tracks || [])) {
            const meta = resolveCuratedTrackMeta(tr.id, tr.title, tr.artist);
            addTrack({
              id: meta.id,
              videoId: meta.videoId,
              _isPlaceholderVid: meta.isPlaceholder,
              title: tr.title,
              artist: tr.artist,
              genre: plData.title,
              source: meta.isPlaceholder ? 'magic_candidate' : 'magic_youtube',
              source_name: plData.title,
              _isMagicKey: true,
              stars: 4.2,
              thumbnail: meta.thumbnail,
              cover_url: meta.thumbnail
            });
          }
        }
      }

      this._cachedCandidatePool = pool;
      this._cachedPoolTimestamp = now;
      return pool;
    },

    rebuildCrateDeck(autoPlayFirst = false) {
      const pool = this.getAllCandidatePool();
      const targetVec = dnaEngine.getEffectiveTargetVector();

      const plTracks = (this.targetPlaylistObj && Array.isArray(this.targetPlaylistObj.tracks))
        ? this.targetPlaylistObj.tracks
        : [];
      let plCentroid = null;
      if (this.targetPlaylistObj) {
        plCentroid = dnaEngine.computePlaylistCentroidVector(plTracks, this.targetPlaylistObj.title || '');
      }

      const eligiblePool = pool.filter(tr => {
        if (plTracks.length > 0 && this.isTrackAlreadyInList(tr, plTracks)) return false;
        if (dnaEngine.isTrackOnCooldown(tr)) return false;
        return true;
      });

      const activePool = eligiblePool.length >= 8
        ? eligiblePool
        : pool.filter(tr => !(plTracks.length > 0 && this.isTrackAlreadyInList(tr, plTracks)));

      const scored = activePool.map(tr => {
        const baseScore = this.targetPlaylistObj
          ? dnaEngine.scoreTrackForPlaylist(tr, this.targetPlaylistObj, plCentroid)
          : dnaEngine.scoreTrackForRecommendation(tr, targetVec);
        const coverBoost = hasRealHttpCover(tr) ? 0.25 : 0;
        const jitter = (Math.random() - 0.5) * 0.08;
        return { track: tr, score: baseScore + coverBoost + jitter };
      });

      scored.sort((a, b) => b.score - a.score);

      const finalDeck = [];
      const tailArtists = [...dnaEngine.bloomFilter.recentArtists];

      for (const entry of scored) {
        const tr = entry.track;
        if (dnaEngine.bloomFilter.hasSeenRecently(tr.id)) continue;
        if (dnaEngine.bloomFilter.wouldViolateArtistCap(tr.artist, tailArtists)) continue;
        finalDeck.push(tr);
        tailArtists.push(String(tr.artist || '').toLowerCase());
        if (finalDeck.length >= 60) break;
      }

      if (finalDeck.length < 15) {
        for (const entry of scored) {
          if (!finalDeck.includes(entry.track)) {
            finalDeck.push(entry.track);
            if (finalDeck.length >= 40) break;
          }
        }
      }

      this.deck = finalDeck;
      this.deckIndex = 0;
      this.renderCrateDigger();

      const active = this.getActiveCrateTrack();
      if (active) {
        dnaEngine.bloomFilter.markSeen(active.id, active.artist);
        if (!dualStreamEngine.currentTrack) {
          dualStreamEngine.currentTrack = active;
          dualStreamEngine.queue = [...this.deck];
          dualStreamEngine.queueIndex = 0;
          dualStreamEngine._updatePlayerMetadataUI(active);
          const fullDur = dualStreamEngine.getTrackFullDurationSec(active);
          dualStreamEngine._updatePlayerProgressUI(0, fullDur);
        }
        if (autoPlayFirst) {
          dualStreamEngine.playTrack(active);
          setTimeout(() => dualStreamEngine.prewarmUpcomingCards(this.deck.slice(1, 3)), 900);
        } else {
          this._ensureRealCoverForTrack(active, 'crateMainCoverImg');
          const next = this.deck[this.deckIndex + 1];
          if (next) this._ensureRealCoverForTrack(next, 'crateNextCoverImg');
          // Diferir prewarm para no competir con el arranque inicial de la app
          setTimeout(() => {
            if (!window.isGameLoadingOrActive) {
              dualStreamEngine.prewarmUpcomingCards(this.deck.slice(0, 2));
            }
          }, 1400);
        }
      }
    },

    handleBrokenYtThumb(imgEl, title = '', artist = '') {
      if (!imgEl || imgEl._ytFixed) return;
      imgEl._ytFixed = true;
      const fallback = (typeof window.getSongCoverFallback === 'function' && title)
        ? window.getSongCoverFallback(title, artist)
        : './app_logo.png';
      imgEl.src = fallback;
      if (title) {
        const dummy = { title, artist };
        graphService.enrichTrackMetadata(dummy).then((meta) => {
          if (meta && meta.artworkUrl600) {
            imgEl.src = meta.artworkUrl600;
          }
        }).catch(() => {});
      }
    },

    _ensureRealCoverForTrack(track, domImgId) {
      if (!track) return;
      if (hasRealHttpCover(track)) return;
      graphService.enrichTrackMetadata(track).then((meta) => {
        if (meta && meta.artworkUrl600) {
          track.artworkUrl600 = meta.artworkUrl600;
          track.thumbnail = meta.artworkUrl600;
          track.cover_url = meta.artworkUrl600;
          if (domImgId) {
            const imgEl = document.getElementById(domImgId);
            if (imgEl) imgEl.src = meta.artworkUrl600;
          }
          if (dualStreamEngine.currentTrack && dualStreamEngine.currentTrack.id === track.id) {
            dualStreamEngine._updatePlayerMetadataUI(track);
          }
        }
      }).catch(() => {});
    },

    getActiveCrateTrack() {
      return this.deck[this.deckIndex] || null;
    },

    setViewMode() {},
    setMediumMode() {},

    // =========================================================================
    // RESOLUCIÓN Y RENDERIZADO DEL VIDEOCLIP OFICIAL DE YOUTUBE ADAPTADO A LA APP
    // =========================================================================
    _getVideoclipTrackKey(track) {
      if (!track) return '';
      const vid = dualStreamEngine._extractTrackYoutubeId(track);
      const idPart = String(track.id || vid || '').trim();
      const titlePart = String(track.title || '').toLowerCase().trim();
      const artistPart = String(track.artist || '').toLowerCase().trim();
      return `${idPart}__${titlePart}__${artistPart}`;
    },

    async resolveTrackVideoclipData(track) {
      if (!track) return { videoStreamUrl: '', videoId: '' };
      if (!this._videoclipDataCache) this._videoclipDataCache = new Map();

      const existingAudioVid = dualStreamEngine._extractTrackYoutubeId(track);
      const existingMvVid = (track.mvVideoId && /^[a-zA-Z0-9_-]{11}$/.test(String(track.mvVideoId)))
        ? String(track.mvVideoId)
        : '';
      const key = this._getVideoclipTrackKey(track);
      if (key && this._videoclipDataCache.has(key)) {
        return this._videoclipDataCache.get(key);
      }

      const repTitle0 = repairSpanishBrokenAccents(track.title || '');
      const repArtist0 = repairSpanishBrokenAccents(track.artist || '');
      const parsedMeta = (typeof window.parseYouTubeMetadataSmart === 'function')
        ? window.parseYouTubeMetadataSmart(repTitle0, repArtist0)
        : { coreTitle: repTitle0, coreArtist: repArtist0 };
      const cleanTitle = String(parsedMeta.coreTitle || repTitle0)
        .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
        .trim();
      const cleanArtist = String(
        (parsedMeta.coreArtist && parsedMeta.coreArtist.toLowerCase() !== 'youtube')
          ? parsedMeta.coreArtist
          : repArtist0
      )
        .replace(/\s*-\s*topic$/i, '')
        .replace(/vevo$/i, '')
        .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
        .replace(/^youtube$/i, '')
        .trim();
      const lookupTerm = `${cleanArtist} ${cleanTitle}`.trim();

      if (existingMvVid) {
        const cachedMvRes = { videoStreamUrl: '', videoId: existingMvVid };
        if (key) this._videoclipDataCache.set(key, cachedMvRes);
        return cachedMvRes;
      }

      // 1. Búsqueda directa de Videoclip Oficial en YouTube (penaliza - Topic, Lyric Video y Audio Oficial)
      const ytMvClientTask = (typeof window.searchYouTubeVideoclipClient === 'function')
        ? window.searchYouTubeVideoclipClient(cleanTitle, cleanArtist, Number(track.durationSec) || 0).catch(() => [])
        : Promise.resolve([]);

      // 2. Búsqueda de Videoclip Oficial en servidor (/api/v1/video/resolve) — lazy fallback solo si el cliente no encuentra nada
      const srvMvTask = async () => {
        try {
          const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
          const durParam = (Number(track.durationSec) > 45) ? `&durationSec=${Math.round(Number(track.durationSec))}` : '';
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 4500);
          const resp = await fetch(
            `${baseUrl}/api/v1/video/resolve?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&q=${encodeURIComponent(lookupTerm)}${durParam}`,
            { signal: ctrl.signal }
          );
          clearTimeout(tid);
          if (resp.ok) return await resp.json();
        } catch (_) {}
        return null;
      };

      // 3. Respaldo iTunes Music Video API (.m4v / .mp4) exigiendo coincidencia real de título Y artista
      const itunesMvTask = (async () => {
        if (!lookupTerm || /^ultimoscruzados$/i.test(cleanArtist)) return '';
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 2400);
          const itunesMvResp = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(lookupTerm)}&entity=musicVideo&limit=6`,
            { signal: ctrl.signal }
          );
          clearTimeout(tid);
          if (itunesMvResp.ok) {
            const itunesData = await itunesMvResp.json();
            const mvList = Array.isArray(itunesData?.results)
              ? itunesData.results.filter(r => r && r.previewUrl && /\.(m4v|mp4)/i.test(r.previewUrl))
              : [];
            if (mvList.length > 0) {
              const normStr = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
              const normArt = normStr(cleanArtist);
              const normTit = normStr(cleanTitle);
              const bestMv = mvList.find(r => {
                const rArt = normStr(r.artistName);
                const rTit = normStr(r.trackName);
                const artOk = !normArt || rArt.includes(normArt) || normArt.includes(rArt);
                const titOk = normTit && rTit && (rTit === normTit || rTit.includes(normTit) || normTit.includes(rTit));
                return artOk && titOk;
              });
              if (bestMv && bestMv.previewUrl) {
                return bestMv.previewUrl;
              }
            }
          }
        } catch (_) {}
        return '';
      })();

      // Cliente-primero (0 bytes Render): consultar YouTube cliente + iTunes Music Video y solo llamar a Render si ambos fallan
      const [ytList, itunesStreamUrl] = await Promise.all([ytMvClientTask, itunesMvTask]);
      const hasClientHit = Boolean(
        itunesStreamUrl ||
        (Array.isArray(ytList) && ytList[0] && /^[a-zA-Z0-9_-]{11}$/.test(String(ytList[0].videoId || '')))
      );
      const srvData = hasClientHit ? null : await srvMvTask();

      const videoStreamUrl = itunesStreamUrl || (srvData && srvData.videoStreamUrl) || '';
      let resolvedVid = '';

      const topClientCand = (Array.isArray(ytList) && ytList[0] && /^[a-zA-Z0-9_-]{11}$/.test(String(ytList[0].videoId || '')))
        ? ytList[0]
        : null;
      const srvVid = (srvData && /^[a-zA-Z0-9_-]{11}$/.test(String(srvData.videoId || '')))
        ? String(srvData.videoId)
        : '';

      const clientScore = topClientCand ? Number(topClientCand.mvScore ?? topClientCand.score ?? 20) : -999;
      const srvScore = srvVid ? Number(srvData.bestScore ?? (srvData.isMusicVideo ? 50 : 10)) : -999;

      if (topClientCand && (!srvVid || clientScore >= srvScore)) {
        if (!existingAudioVid || clientScore >= -10) {
          resolvedVid = String(topClientCand.videoId);
        }
        if (topClientCand.durationSec && topClientCand.durationSec > 45 && (!track.durationSec || track.durationSec < 45)) {
          track.durationSec = topClientCand.durationSec;
          if (dualStreamEngine && dualStreamEngine.currentTrack && dualStreamEngine.currentTrack.id === track.id) {
            dualStreamEngine._updatePlayerProgressUI(dualStreamEngine.getCurrentSongTimeSec(), topClientCand.durationSec);
          }
          if (karaokeService) {
            karaokeService.recalibrateForActualAudio(track, topClientCand.durationSec).catch(() => {});
          }
        }
      } else if (srvVid && (!existingAudioVid || srvScore >= -10)) {
        resolvedVid = srvVid;
      }

      if (resolvedVid) {
        track.mvVideoId = resolvedVid;
        if (!existingAudioVid && track.id) {
          track.videoId = resolvedVid;
        }
      } else if (existingAudioVid) {
        resolvedVid = existingAudioVid;
      }

      const result = { videoStreamUrl: videoStreamUrl || '', videoId: resolvedVid || '' };
      if (key && (result.videoStreamUrl || result.videoId)) {
        this._videoclipDataCache.set(key, result);
      }
      return result;
    },

    async resolveTrackYouTubeVideoId(track) {
      const data = await this.resolveTrackVideoclipData(track);
      return data.videoId || '';
    },

    toggleCrateVideoclipMode(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      this.crateVideoclipMode = !this.crateVideoclipMode;
      const btn = document.getElementById('crateVideoclipToggleBtn');
      if (btn) btn.classList.toggle('active', this.crateVideoclipMode);
      const active = this.getActiveCrateTrack();
      if (this.crateVideoclipMode && active) {
        if (!dualStreamEngine.isPlaying() || dualStreamEngine.currentTrack?.id !== active.id) {
          dualStreamEngine.playTrack(active);
        }
        this._mountCrateVideoclipForTrack(active);
      } else {
        const wrap = document.getElementById('crateMainVideoclipWrap');
        if (wrap) {
          wrap.innerHTML = '';
          wrap.classList.add('hidden');
        }
      }
    },

    async _mountCrateVideoclipForTrack(track) {
      const wrap = document.getElementById('crateMainVideoclipWrap');
      if (!wrap || !this.crateVideoclipMode || !track) return;
      wrap.classList.remove('hidden');
      wrap.innerHTML = `<div class="crate-videoclip-loading">Cargando videoclip oficial...</div>`;
      const reqKey = this._getVideoclipTrackKey(track);
      const clipData = await this.resolveTrackVideoclipData(track);
      if (!this.crateVideoclipMode || this._getVideoclipTrackKey(this.getActiveCrateTrack()) !== reqKey) return;

      if (clipData.videoId) {
        const startSec = Math.max(0, Math.round(dualStreamEngine.getCurrentSongTimeSec() || 0));
        wrap.innerHTML = `
          <iframe
            class="crate-videoclip-iframe"
            src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(clipData.videoId)}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0&playsinline=1&start=${startSec}&loop=1&playlist=${encodeURIComponent(clipData.videoId)}"
            title="Videoclip Oficial"
            frameborder="0"
            allow="autoplay; encrypted-media; picture-in-picture"
          ></iframe>
        `;
        return;
      }

      if (clipData.videoStreamUrl) {
        wrap.innerHTML = `
          <video
            class="w-full h-full object-cover"
            src="${clipData.videoStreamUrl}"
            autoplay
            muted
            loop
            playsinline
          ></video>
        `;
        const vEl = wrap.querySelector('video');
        if (vEl) vEl.play().catch(() => {});
        return;
      }

      wrap.innerHTML = `<div class="crate-videoclip-loading">Videoclip no disponible</div>`;
    },

    syncVideoclipIfActive(track) {
      try {
        const cont = document.getElementById('npVideoclipIframeBox');
        if (!cont || !track) return;
        const baseKey = this._getVideoclipTrackKey(track);
        const curAttr = cont.getAttribute('data-vid-key') || '';
        if (curAttr && (curAttr === `${baseKey}__auto` || curAttr === `${baseKey}__yt`)) return;

        // Detener inmediatamente cualquier vídeo o iframe de la canción anterior
        const oldVid = cont.querySelector('video');
        if (oldVid) {
          try { oldVid.pause(); oldVid.removeAttribute('src'); oldVid.load(); } catch (_) {}
        }
        const oldIframe = cont.querySelector('iframe');
        if (oldIframe) {
          try { oldIframe.src = 'about:blank'; } catch (_) {}
        }
        cont.removeAttribute('data-vid-key');
        cont.innerHTML = '';

        const stage = document.getElementById('npVideoclipStageContainer');
        const tabBtn = document.getElementById('npTabVideoclipBtn');
        const isVideoclipTabActive = (stage && !stage.classList.contains('hidden')) || (tabBtn && tabBtn.classList.contains('active'));
        if (isVideoclipTabActive) {
          this._mountNowPlayingVideoclipForTrack(track);
        }
      } catch (_) {}
    },

    _sendVideoclipYtCommand(func, args = []) {
      try {
        const ifr = document.getElementById('npActiveYtVideoclipIframe');
        if (ifr && ifr.contentWindow) {
          ifr.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
        }
      } catch (_) {}
    },

    syncActiveVideoclipPlayback(eventType = 'tick', explicitSec = null) {
      try {
        const cont = document.getElementById('npVideoclipIframeBox');
        const stage = document.getElementById('npVideoclipStageContainer');
        if (!cont || !stage || stage.classList.contains('hidden')) return;

        const targetSec = explicitSec !== null
          ? Number(explicitSec)
          : (Number(dualStreamEngine.getCurrentSongTimeSec()) || 0);
        const playing = dualStreamEngine.isPlaying();
        const now = performance.now();

        const vidEl = cont.querySelector('#npActiveVideoclipVideoEl');
        if (vidEl) {
          vidEl.muted = true;
          if (!playing || eventType === 'pause') {
            if (!vidEl.paused) vidEl.pause();
            if (eventType === 'seek') {
              try { vidEl.currentTime = targetSec; } catch (_) {}
            }
            return;
          }
          if (vidEl.paused) vidEl.play().catch(() => {});
          if (eventType === 'seek' || (Number.isFinite(vidEl.duration) && vidEl.duration > 45 && Math.abs((vidEl.currentTime || 0) - targetSec) > 0.4)) {
            try { vidEl.currentTime = targetSec; } catch (_) {}
          }
          return;
        }

        const ifr = cont.querySelector('#npActiveYtVideoclipIframe');
        if (!ifr) return;
        this._sendVideoclipYtCommand('mute', []);

        if (!playing || eventType === 'pause') {
          if (eventType === 'seek') {
            this._sendVideoclipYtCommand('seekTo', [Math.max(0, Math.floor(targetSec)), true]);
          }
          if (eventType === 'pause' || !this._videoclipForcedPaused) {
            this._sendVideoclipYtCommand('pauseVideo', []);
            this._videoclipForcedPaused = true;
          }
          this._lastVideoclipSyncMs = now;
          this._lastVideoclipSyncedAudioSec = targetSec;
          return;
        }

        if (eventType === 'seek') {
          this._videoclipForcedPaused = false;
          this._lastVideoclipSyncMs = now;
          this._lastVideoclipSyncedAudioSec = targetSec;
          this._sendVideoclipYtCommand('seekTo', [Math.max(0, Math.floor(targetSec)), true]);
          this._sendVideoclipYtCommand('playVideo', []);
          return;
        }

        if (eventType === 'play' || this._videoclipForcedPaused) {
          this._videoclipForcedPaused = false;
          this._lastVideoclipSyncMs = now;
          this._lastVideoclipSyncedAudioSec = targetSec;
          this._sendVideoclipYtCommand('seekTo', [Math.max(0, Math.floor(targetSec)), true]);
          this._sendVideoclipYtCommand('playVideo', []);
          return;
        }

        if (!this._lastVideoclipSyncMs) {
          this._lastVideoclipSyncMs = now;
          this._lastVideoclipSyncedAudioSec = targetSec;
        } else {
          const wallElapsed = (now - this._lastVideoclipSyncMs) / 1000;
          const expectedVideoSec = (this._lastVideoclipSyncedAudioSec || 0) + wallElapsed;
          if (Math.abs(targetSec - expectedVideoSec) > 1.15) {
            this._lastVideoclipSyncMs = now;
            this._lastVideoclipSyncedAudioSec = targetSec;
            this._sendVideoclipYtCommand('seekTo', [Math.max(0, Math.floor(targetSec)), true]);
            this._sendVideoclipYtCommand('playVideo', []);
          }
        }
      } catch (_) {}
    },

    async _mountNowPlayingVideoclipForTrack(track, forceYoutubeIframe = false) {
      const cont = document.getElementById('npVideoclipIframeBox');
      if (!cont || !track) return;
      const baseKey = this._getVideoclipTrackKey(track);
      const trackKey = `${baseKey}__${forceYoutubeIframe ? 'yt' : 'auto'}`;
      if (cont.getAttribute('data-vid-key') === trackKey && (cont.querySelector('video') || cont.querySelector('iframe'))) {
        this.syncActiveVideoclipPlayback(dualStreamEngine.isPlaying() ? 'play' : 'pause');
        return;
      }

      const mountReqId = (this._videoclipMountReqId = (this._videoclipMountReqId || 0) + 1);
      this._videoclipForcedPaused = !dualStreamEngine.isPlaying();

      const cover = getBestTrackCover(track);
      cont.removeAttribute('data-vid-key');
      cont.innerHTML = `
        <div class="relative w-full h-full rounded-2xl overflow-hidden bg-black flex flex-col items-center justify-center">
          <img src="${cover}" onerror="this.onerror=null; this.src='./app_logo.png';" class="w-full h-full object-cover opacity-35" alt="">
          <div class="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
            <div class="text-xs font-bold text-amber-200">Sincronizando videoclip oficial...</div>
          </div>
        </div>
      `;

      const clipData = await this.resolveTrackVideoclipData(track);
      const currentActiveTrack = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (mountReqId !== this._videoclipMountReqId || (currentActiveTrack && this._getVideoclipTrackKey(currentActiveTrack) !== baseKey)) {
        return;
      }

      if (clipData.videoId) {
        cont.setAttribute('data-vid-key', trackKey);
        const startSec = Math.max(0, Math.floor(dualStreamEngine.getCurrentSongTimeSec() || 0));
        this._lastVideoclipSyncMs = performance.now();
        this._lastVideoclipSyncedAudioSec = startSec;
        const origin = encodeURIComponent((window.location && window.location.origin) || 'https://renacer.onrender.com');
        cont.innerHTML = `
          <iframe
            id="npActiveYtVideoclipIframe"
            class="w-full h-full rounded-2xl pointer-events-auto"
            src="https://www.youtube.com/embed/${encodeURIComponent(clipData.videoId)}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0&playsinline=1&enablejsapi=1&start=${startSec}&loop=1&playlist=${encodeURIComponent(clipData.videoId)}&origin=${origin}"
            title="Videoclip Oficial Sincronizado"
            frameborder="0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          ></iframe>
        `;
        const ifr = cont.querySelector('#npActiveYtVideoclipIframe');
        if (ifr) {
          const resyncAfterLoad = () => {
            if (mountReqId !== this._videoclipMountReqId) return;
            const liveSec = Math.max(0, Math.floor(dualStreamEngine.getCurrentSongTimeSec() || 0));
            this._lastVideoclipSyncMs = performance.now();
            this._lastVideoclipSyncedAudioSec = liveSec;
            this._sendVideoclipYtCommand('mute', []);
            this._sendVideoclipYtCommand('seekTo', [liveSec, true]);
            this._sendVideoclipYtCommand(dualStreamEngine.isPlaying() ? 'playVideo' : 'pauseVideo', []);
          };
          ifr.addEventListener('load', () => {
            resyncAfterLoad();
            setTimeout(resyncAfterLoad, 350);
            setTimeout(resyncAfterLoad, 950);
          }, { once: true });
        }
        return;
      }

      if (clipData.videoStreamUrl) {
        cont.setAttribute('data-vid-key', trackKey);
        cont.innerHTML = `
          <div class="relative w-full h-full rounded-2xl overflow-hidden bg-black">
            <video
              id="npActiveVideoclipVideoEl"
              class="w-full h-full object-cover"
              src="${clipData.videoStreamUrl}"
              poster="${cover}"
              autoplay
              muted
              loop
              playsinline
            ></video>
          </div>
        `;
        const vidEl = cont.querySelector('#npActiveVideoclipVideoEl');
        if (vidEl) {
          vidEl.play().catch(() => {});
        }
        return;
      }

      cont.setAttribute('data-vid-key', trackKey);
      cont.innerHTML = `
        <div class="relative w-full h-full rounded-2xl overflow-hidden bg-black flex flex-col items-center justify-center">
          <img src="${cover}" onerror="this.onerror=null; this.src='./app_logo.png';" class="w-full h-full object-cover opacity-45" alt="">
          <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/70 flex flex-col items-center justify-center p-4 text-center">
            <img src="${cover}" onerror="this.onerror=null; this.src='./app_logo.png';" class="w-24 h-24 rounded-xl object-cover shadow-2xl border border-white/20 mb-2" alt="">
            <div class="text-xs font-extrabold text-white">${escapeHtmlSafe(track.title || '')}</div>
            <div class="text-[11px] text-amber-300/90 font-semibold">${escapeHtmlSafe(track.artist || '')}</div>
          </div>
        </div>
      `;
    },

    toggleTubeAmpPanel(forceState) {
      const panel = document.getElementById('analogDnaTunerPanel');
      if (!panel) return;
      if (typeof forceState === 'boolean') {
        panel.classList.toggle('open', forceState);
      } else {
        panel.classList.toggle('open');
      }
      this._syncDialsUI();
    },

    toggleAlgorithmTunerPanel() {
      this.toggleTubeAmpPanel();
    },

    onDialChange(dialName, rawVal) {
      this.onDialInput(dialName, rawVal);
      if (this._dialDebounceTimer) clearTimeout(this._dialDebounceTimer);
      this._dialDebounceTimer = setTimeout(() => {
        this.rebuildCrateDeck(false);
        this.refreshCarousels();
      }, 220);
    },

    onDialInput(dialName, rawVal) {
      dnaEngine.setDial(dialName, rawVal);
      this._syncDialsUI();
    },

    toggleDontCare(dimKey) {
      if (!(dimKey in dnaEngine.dontCare)) return;
      const nextState = !dnaEngine.dontCare[dimKey];
      dnaEngine.setDontCare(dimKey, nextState);
      this._syncDialsUI();
      this.rebuildCrateDeck(false);
      this.refreshCarousels();
    },

    setAllDontCare(flag = true) {
      for (const k of ['era', 'energy', 'vocal', 'discovery']) {
        dnaEngine.dontCare[k] = Boolean(flag);
      }
      dnaEngine.saveToStorage(true);
      this._syncDialsUI();
      this.rebuildCrateDeck(false);
      this.refreshCarousels();
      if (flag && typeof window.showSuccessToast === 'function') {
        window.showSuccessToast('Preferencias abiertas: recomendando de todas las épocas y estilos');
      }
    },

    applyPreferencePreset(presetName) {
      if (presetName === 'any') {
        this.setAllDontCare(true);
        return;
      }
      for (const k of ['era', 'energy', 'vocal', 'discovery']) {
        dnaEngine.dontCare[k] = false;
      }
      if (presetName === 'piano_relax') {
        dnaEngine.dials.era = 20;
        dnaEngine.dials.energy = 25;
        dnaEngine.dials.vocal = 12;
        dnaEngine.dials.discovery = 40;
      } else if (presetName === 'rock_anthems') {
        dnaEngine.dials.era = 48;
        dnaEngine.dials.energy = 85;
        dnaEngine.dials.vocal = 80;
        dnaEngine.dials.discovery = 35;
      } else if (presetName === 'modern_hits') {
        dnaEngine.dials.era = 92;
        dnaEngine.dials.energy = 72;
        dnaEngine.dials.vocal = 85;
        dnaEngine.dials.discovery = 50;
      }
      dnaEngine.saveToStorage(true);
      this._syncDialsUI();
      this.rebuildCrateDeck(true);
      this.refreshCarousels();
    },

    applyDialsAndRefreshDeck() {
      this.rebuildCrateDeck(true);
      this.refreshCarousels();
    },

    syncDialsUIFromState() {
      this._syncDialsUI();
    },

    _syncDialsUI() {
      const d = dnaEngine.dials;
      const dc = dnaEngine.dontCare;
      const map = [
        {
          key: 'discovery',
          sliders: ['dialInput_discovery', 'dialSliderDiscovery'],
          vals: ['dialVal_discovery', 'dialValDiscovery'],
          fmt: v => dc.discovery ? 'No me importa (Cualquier novedad)' : (v < 35 ? `Mis favoritos (${v}%)` : (v > 70 ? `Sorpréndeme (${v}%)` : `Equilibrado (${v}%)`))
        },
        {
          key: 'energy',
          sliders: ['dialInput_energy', 'dialSliderEnergy'],
          vals: ['dialVal_energy', 'dialValEnergy'],
          fmt: v => dc.energy ? 'No me importa (Cualquier ritmo)' : (v < 35 ? `Calma · ${Math.round(65 + v * 1.1)} BPM` : (v > 70 ? `Intenso · ${Math.round(65 + v * 1.1)} BPM` : `Medio · ${Math.round(65 + v * 1.1)} BPM`))
        },
        {
          key: 'era',
          sliders: ['dialInput_era', 'dialSliderEra'],
          vals: ['dialVal_era', 'dialValEra'],
          fmt: v => dc.era ? 'No me importa (Todas las épocas)' : (v < 30 ? 'Clásicos / 60s-70s' : (v < 68 ? '80s & 90s' : 'Actuales 2000s-Hoy'))
        },
        {
          key: 'vocal',
          sliders: ['dialInput_vocal', 'dialSliderVocal'],
          vals: ['dialVal_vocal', 'dialValVocal'],
          fmt: v => dc.vocal ? 'No me importa (Voz o Instrumental)' : (v < 30 ? `Piano Solo (${v}%)` : (v > 70 ? `Con Voz (${v}%)` : `Mixto (${v}%)`))
        }
      ];

      for (const item of map) {
        const val = d[item.key] ?? 50;
        const isIgnored = Boolean(dc[item.key]);
        for (const sId of item.sliders) {
          const sl = document.getElementById(sId);
          if (sl) sl.value = String(val);
        }
        for (const vId of item.vals) {
          const vl = document.getElementById(vId);
          if (vl) vl.textContent = item.fmt(val);
        }
        const dcBtn = document.getElementById(`dontCareBtn_${item.key}`);
        if (dcBtn) dcBtn.classList.toggle('active', isIgnored);
        const cardEl = document.getElementById(`prefCard_${item.key}`);
        if (cardEl) cardEl.classList.toggle('dont-care-mode', isIgnored);
      }
    },

    _buildSwipeCardInnerHtml(track, isTopCard) {
      const cover = getBestTrackCover(track);
      const isPlayingThis = isTopCard && dualStreamEngine.isPlaying() && dualStreamEngine.currentTrack?.id === track.id;
      const isFav = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(track.id)) ||
                    dnaEngine.likes.has(String(track.id));
      const coverImgId = isTopCard ? 'crateMainCoverImg' : 'crateNextCoverImg';
      const vinylDiscId = isTopCard ? 'crateMainVinylDisc' : 'crateNextVinylDisc';
      const isPlaylistMode = Boolean(this.targetPlaylistObj);
      const rightStampText = isPlaylistMode
        ? `+ ${(this.targetPlaylistObj.title || 'PLAYLIST').toUpperCase().slice(0, 16)}`
        : 'ME GUSTA';

      return `
        ${isTopCard ? `
          <div id="crateStampLike" class="crate-stamp-badge crate-stamp-like">${escapeHtmlSafe(rightStampText)}</div>
          <div id="crateStampPass" class="crate-stamp-badge crate-stamp-pass">PASAR</div>
          <div id="crateStampPlay" class="crate-stamp-badge crate-stamp-play">JUGAR</div>
        ` : ''}

        <!-- Carátula cuadrada grande centrada con videoclip opcional y disco de vinilo asomando -->
        <div class="crate-cover-vinyl-wrap" ${isTopCard ? `onclick="window.DiscoverHomeApp.togglePreviewCurrentCrateCard()"` : ''}>
          <div id="${vinylDiscId}" class="crate-peeking-vinyl ${isPlayingThis ? 'spinning' : ''}">
            <div class="crate-peeking-vinyl-grooves"></div>
            <div class="crate-peeking-vinyl-center"></div>
          </div>
          <div class="crate-square-cover-frame">
            <img id="${coverImgId}" src="${cover}" onload="if(this.naturalWidth>0 && this.naturalWidth<=120){ window.DiscoverHomeApp && window.DiscoverHomeApp.handleBrokenYtThumb(this, '${escapeHtmlSafe(track.title).replace(/'/g, "\\'")}', '${escapeHtmlSafe(track.artist).replace(/'/g, "\\'")}'); }" onerror="this.onerror=null; this.src='./app_logo.png';" alt="" class="crate-square-cover-img">
            ${isTopCard ? `
              <div id="crateMainVideoclipWrap" class="crate-videoclip-iframe-wrap ${this.crateVideoclipMode ? '' : 'hidden'}"></div>
              <button type="button" id="crateVideoclipToggleBtn" onclick="window.DiscoverHomeApp.toggleCrateVideoclipMode(event)" class="crate-videoclip-pill-btn ${this.crateVideoclipMode ? 'active' : ''}" title="Alternar Portada / Videoclip de YouTube">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                <span>Videoclip</span>
              </button>
              <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.openTrackOptionsSheetForCurrent();" class="crate-card-more-dots-btn" title="Más opciones de la canción">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Título en grande y Artista en gris suave centrados -->
        <div class="crate-track-info">
          <h3 class="crate-song-title">${escapeHtmlSafe(track.title)}</h3>
          <p class="crate-song-artist">${escapeHtmlSafe(track.artist)}</p>
        </div>

        <!-- Fila inferior única con 4 botones modernos centrados -->
        <div class="crate-clean-actions-row">
          <button type="button" ${isTopCard ? `onclick="window.DiscoverHomeApp.swipeLeftPass()"` : ''} class="btn-swipe-circle pass" title="Pasar canción">
            ${SVG_ICONS.close}
          </button>
          <button type="button" ${isTopCard ? `onclick="window.DiscoverHomeApp.swipeUpPlayPiano()"` : ''} class="btn-swipe-play-gold" title="Jugar al piano">
            ${SVG_ICONS.piano}
            <span>Jugar</span>
          </button>
          <button type="button" ${isTopCard ? `onclick="window.DiscoverHomeApp.swipeRightLike()"` : ''} class="btn-swipe-circle like ${isFav || isPlaylistMode ? 'liked' : ''}" title="${isPlaylistMode ? 'Añadir a la playlist seleccionada' : 'Me gusta'}">
            ${isPlaylistMode ? SVG_ICONS.plus : (isFav ? SVG_ICONS.heartFilled : SVG_ICONS.heartOutline)}
          </button>
          <button type="button" ${isTopCard ? `onclick="window.DiscoverHomeApp.openTrackOptionsSheetForCurrent()"` : ''} class="btn-swipe-circle add" title="Opciones, playlist, descargar o cola">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
          </button>
        </div>
      `;
    },

    renderCrateDigger() {
      const stage = document.getElementById('crateDiggerStageContainer');
      if (!stage) return;

      const track = this.getActiveCrateTrack();
      if (!track) {
        stage.innerHTML = `<div class="p-6 text-center text-xs text-gray-400">Cargando canciones...</div>`;
        return;
      }

      const nextTrack = this.deck[this.deckIndex + 1] || this.deck[0] || null;

      stage.innerHTML = `
        <div class="crate-deck-stage">
          ${nextTrack && nextTrack.id !== track.id ? `
            <div id="crateNextSwipeCard" class="crate-swipe-card crate-next-underlay" aria-hidden="true">
              ${this._buildSwipeCardInnerHtml(nextTrack, false)}
            </div>
          ` : ''}

          <div id="crateActiveSwipeCard" class="crate-swipe-card z-10">
            ${this._buildSwipeCardInnerHtml(track, true)}
          </div>
        </div>
      `;

      this._ensureRealCoverForTrack(track, 'crateMainCoverImg');
      if (nextTrack) this._ensureRealCoverForTrack(nextTrack, 'crateNextCoverImg');
      if (this.crateVideoclipMode) {
        this._mountCrateVideoclipForTrack(track);
      }
      this._attachCardSwipeGestures();
    },

    _attachCardSwipeGestures() {
      if (typeof this._cleanupCardGestureListeners === 'function') {
        try { this._cleanupCardGestureListeners(); } catch (_) {}
        this._cleanupCardGestureListeners = null;
      }

      const card = document.getElementById('crateActiveSwipeCard');
      const nextCard = document.getElementById('crateNextSwipeCard');
      if (!card) return;

      let startX = 0;
      let startY = 0;
      let currentX = 0;
      let currentY = 0;
      let isDragging = false;

      const stampLike = document.getElementById('crateStampLike');
      const stampPass = document.getElementById('crateStampPass');
      const stampPlay = document.getElementById('crateStampPlay');

      const resetCardPosition = () => {
        isDragging = false;
        currentX = 0;
        currentY = 0;
        card.classList.remove('dragging');
        card.style.transform = '';
        card.style.opacity = '';
        if (nextCard) {
          nextCard.style.transform = '';
          nextCard.style.opacity = '';
        }
        if (stampLike) stampLike.style.opacity = '0';
        if (stampPass) stampPass.style.opacity = '0';
        if (stampPlay) stampPlay.style.opacity = '0';
      };

      const onPointerDown = (e) => {
        if (e.target.closest('button') || e.target.closest('iframe')) return;
        isDragging = true;
        startX = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
        startY = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;
        currentX = 0;
        currentY = 0;
        card.classList.add('dragging');
      };

      const onPointerMove = (e) => {
        if (!isDragging) return;
        const cx = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? startX;
        const cy = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? startY;
        const dx = cx - startX;
        const dy = cy - startY;

        if (dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          resetCardPosition();
          return;
        }

        currentX = dx;
        currentY = Math.min(28, dy);

        const rot = currentX * 0.05;
        card.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`;

        if (nextCard) {
          const progress = Math.min(1, Math.hypot(currentX, currentY) / 110);
          const scale = 0.96 + progress * 0.04;
          const opacity = 0.72 + progress * 0.28;
          nextCard.style.transform = `scale(${scale.toFixed(3)}) translateY(${(6 * (1 - progress)).toFixed(1)}px)`;
          nextCard.style.opacity = String(opacity.toFixed(2));
        }

        if (stampLike) stampLike.style.opacity = currentX > 35 ? String(Math.min(1, (currentX - 35) / 60)) : '0';
        if (stampPass) stampPass.style.opacity = currentX < -35 ? String(Math.min(1, (-currentX - 35) / 60)) : '0';
        if (stampPlay) stampPlay.style.opacity = (currentY < -45 && Math.abs(currentX) < 60) ? String(Math.min(1, (-currentY - 45) / 55)) : '0';
      };

      const onPointerUp = () => {
        if (!isDragging) return;
        isDragging = false;
        card.classList.remove('dragging');

        if (currentY < -75 && Math.abs(currentX) < 75) {
          this.swipeUpPlayPiano();
        } else if (currentX > 75) {
          this.swipeRightLike();
        } else if (currentX < -75) {
          this.swipeLeftPass();
        } else {
          resetCardPosition();
        }
      };

      const onPointerCancel = () => {
        if (!isDragging) return;
        resetCardPosition();
      };

      card.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      window.addEventListener('touchcancel', onPointerCancel);
      window.addEventListener('blur', onPointerCancel);

      this._cleanupCardGestureListeners = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('touchcancel', onPointerCancel);
        window.removeEventListener('blur', onPointerCancel);
      };
    },

    togglePreviewCurrentCrateCard() {
      const track = this.getActiveCrateTrack();
      if (!track) return;
      if (dualStreamEngine.currentTrack?.id === track.id &&
          dualStreamEngine.activeSourceType !== 'none' &&
          (dualStreamEngine.fullAudio.src || dualStreamEngine.previewAudio.src)) {
        dualStreamEngine.togglePlayPause();
      } else {
        dualStreamEngine.playTrack(track);
      }
    },

    // =========================================================================
    // GUARDADO GARANTIZADO EN FAVORITOS Y PLAYLISTS DESDE "PARA TI" Y OPCIONES
    // =========================================================================
    _normalizeTrackForVaultStorage(track) {
      if (!track) return null;
      const cover = getBestTrackCover(track);
      const id = String(track.id || `magic_yt_${track.videoId || Date.now()}`);
      const isTop = Boolean(track.is_top_song || id.startsWith('top_'));
      return {
        ...track,
        id,
        videoId: track.videoId || (/^[a-zA-Z0-9_-]{11}$/.test(id.replace(/^magic_yt_/, '')) ? id.replace(/^magic_yt_/, '') : ''),
        title: track.title || 'Canción',
        artist: track.artist || 'Artista',
        thumbnail: cover,
        cover_url: cover,
        artworkUrl600: cover,
        previewUrl: track.previewUrl || track.preview_url || '',
        preview_url: track.preview_url || track.previewUrl || '',
        is_top_song: isTop,
        source: track.source || (isTop ? 'top_catalog' : 'magic_youtube'),
        source_name: track.source_name || (isTop ? 'Hit Oficial' : 'Auto-Piano IA'),
        _isMagicKey: Boolean(track._isMagicKey || !isTop),
        difficulties: Array.isArray(track.difficulties) && track.difficulties.length > 0
          ? track.difficulties
          : ['Fácil', 'Media', 'Difícil', 'Extrema'],
        addedAt: Date.now()
      };
    },

    async saveTrackToFavoritesNormalized(track, showToast = true) {
      const norm = this._normalizeTrackForVaultStorage(track);
      if (!norm) return false;
      dnaEngine.recordLike(norm);

      if (typeof window.favoriteIdsSet !== 'undefined') {
        window.favoriteIdsSet.add(norm.id);
      }
      if (Array.isArray(window.searchResultsCache) && !window.searchResultsCache.some(s => s && String(s.id) === norm.id)) {
        window.searchResultsCache.unshift(norm);
      }

      if (typeof window.IndexedDBStorage !== 'undefined') {
        try {
          if (typeof window.IndexedDBStorage.putFavoriteRecord === 'function') {
            await window.IndexedDBStorage.putFavoriteRecord(norm);
          } else if (typeof window.IndexedDBStorage.saveFavorite === 'function') {
            await window.IndexedDBStorage.saveFavorite(norm);
          }
        } catch (err) {
          console.warn('Error guardando favorito en IndexedDB:', err);
        }
      }

      if (typeof window.updateLibraryVaultBadges === 'function') {
        window.updateLibraryVaultBadges();
      }
      if (window.currentActiveTab === 'library' && typeof window.renderFavoritesSubtab === 'function') {
        window.renderFavoritesSubtab();
      }
      if (typeof window.scheduleCloudProfileSync === 'function') {
        window.scheduleCloudProfileSync();
      }
      if (showToast && typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(`Guardada en Tus Me Gusta: ${norm.title}`);
      }
      return true;
    },

    async saveTrackToPlaylistNormalized(track, playlistId, showToast = true) {
      const norm = this._normalizeTrackForVaultStorage(track);
      if (!norm || !playlistId) return false;
      dnaEngine.recordLike(norm);

      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getPlaylist === 'function') {
        try {
          const freshPl = await window.IndexedDBStorage.getPlaylist(playlistId).catch(() => null) ||
            (this.targetPlaylistObj && String(this.targetPlaylistObj.id) === String(playlistId) ? this.targetPlaylistObj : null);
          if (!freshPl) return false;
          if (!Array.isArray(freshPl.tracks)) freshPl.tracks = [];
          const alreadyIn = this.isTrackAlreadyInList(norm, freshPl.tracks);
          if (!alreadyIn) {
            freshPl.tracks.push({
              id: norm.id,
              videoId: norm.videoId || '',
              title: norm.title,
              artist: norm.artist,
              thumbnail: norm.thumbnail,
              cover_url: norm.cover_url,
              previewUrl: norm.previewUrl || '',
              source: norm.source,
              _isMagicKey: norm._isMagicKey,
              is_top_song: norm.is_top_song,
              addedAt: Date.now()
            });
            freshPl.item_count = freshPl.tracks.length;
            if (typeof window.IndexedDBStorage.putPlaylist === 'function') {
              await window.IndexedDBStorage.putPlaylist(freshPl);
            } else if (typeof window.IndexedDBStorage.savePlaylist === 'function') {
              await window.IndexedDBStorage.savePlaylist(freshPl);
            }
          }
          if (this.targetPlaylistObj && String(this.targetPlaylistObj.id) === String(playlistId)) {
            this.targetPlaylistObj = freshPl;
          }
          if (typeof window.updateLibraryVaultBadges === 'function') {
            window.updateLibraryVaultBadges();
          }
          if (window.currentActiveTab === 'library' && typeof window.renderPlaylistsSubtab === 'function') {
            window.renderPlaylistsSubtab();
          }
          if (typeof window.scheduleCloudProfileSync === 'function') {
            window.scheduleCloudProfileSync();
          }
          if (showToast && typeof window.showSuccessToast === 'function') {
            window.showSuccessToast(alreadyIn ? `Ya estaba en "${freshPl.title}"` : `Añadida a "${freshPl.title}": ${norm.title}`);
          }
          return true;
        } catch (err) {
          console.warn('Error guardando canción en playlist:', err);
        }
      }
      return false;
    },

    async swipeRightLike() {
      const track = this.getActiveCrateTrack();
      if (!track) return;

      const cover = getBestTrackCover(track);
      triggerGoldenVinylFlyAnimation(cover);

      if (this.targetPlaylistObj && this.targetPlaylistObj.id) {
        this.saveTrackToPlaylistNormalized(track, this.targetPlaylistObj.id, true);
      } else {
        this.saveTrackToFavoritesNormalized(track, true);
      }

      const card = document.getElementById('crateActiveSwipeCard');
      const nextCard = document.getElementById('crateNextSwipeCard');
      if (card) {
        card.style.transform = 'translate3d(115%, -8px, 0) rotate(14deg)';
        card.style.opacity = '0';
      }
      if (nextCard) {
        nextCard.style.transform = 'scale(1) translateY(0)';
        nextCard.style.opacity = '1';
      }
      setTimeout(() => {
        this._advanceToNextCard(true);
        this._renderUserPlaylistsCarousel();
      }, 140);
    },

    swipeLeftPass() {
      const track = this.getActiveCrateTrack();
      if (!track) return;

      playVinylNeedleScratchSound();
      dnaEngine.recordPass(track);

      const card = document.getElementById('crateActiveSwipeCard');
      const nextCard = document.getElementById('crateNextSwipeCard');
      if (card) {
        card.style.transform = 'translate3d(-115%, 8px, 0) rotate(-14deg)';
        card.style.opacity = '0';
      }
      if (nextCard) {
        nextCard.style.transform = 'scale(1) translateY(0)';
        nextCard.style.opacity = '1';
      }
      setTimeout(() => {
        this._advanceToNextCard(true);
      }, 140);
    },

    swipeUpPlayPiano() {
      const track = this.getActiveCrateTrack();
      if (!track) return;
      this.launchPianoGameForTrack(track);
    },

    _advanceToNextCard(autoPlay = true) {
      this.deckIndex += 1;
      if (this.deckIndex >= this.deck.length) {
        this.rebuildCrateDeck(autoPlay);
        return;
      }
      const nextTrack = this.getActiveCrateTrack();
      if (nextTrack) {
        dnaEngine.bloomFilter.markSeen(nextTrack.id, nextTrack.artist);
        dnaEngine.saveToStorage(false);
      }
      this.renderCrateDigger();

      if (nextTrack) {
        dualStreamEngine.prewarmUpcomingCards(this.deck.slice(this.deckIndex + 1, this.deckIndex + 4));
        if (autoPlay) {
          dualStreamEngine.playTrack(nextTrack);
        }
      }
    },

    async launchPianoGameForTrack(track, explicitDifficulty = null) {
      if (!track) return;
      // CRÍTICO: Desbloquear el motor de audio del juego dentro del gesto táctil directo del usuario
      if (window.engine && window.engine.sync && typeof window.engine.sync.unlockAudio === 'function') {
        window.engine.sync.unlockAudio();
      }
      // Cerrar de inmediato el modal del tocadiscos y desmontar su videoclip para liberar 100% de GPU/compositor
      if (typeof this.closeNowPlayingModal === 'function') {
        try { this.closeNowPlayingModal(); } catch (_) {}
      }
      dualStreamEngine.pauseForGameplayWithFade(160);

      if (dualStreamEngine.currentTrack?.id === track.id && dualStreamEngine.fullTrackBlob) {
        dualStreamEngine._storeFullBlobInGlobalCache(track, dualStreamEngine.fullTrackBlob);
      }

      const vid = dualStreamEngine._extractTrackYoutubeId(track);
      const id = String(track.id || (vid ? `magic_yt_${vid}` : `track_${Date.now()}`));
      track.id = id;
      if (!window._selectedMagicAudioCandidate) window._selectedMagicAudioCandidate = {};
      window._selectedMagicAudioCandidate[id] = track;

      if (explicitDifficulty && typeof window.syncDifficultyToGameModal === 'function') {
        window.syncDifficultyToGameModal(explicitDifficulty);
      }

      if (track.is_top_song || id.startsWith('top_')) {
        if (typeof window.playTopSong === 'function') {
          window.playTopSong(id, explicitDifficulty || window._selectedModalDifficulty || 'Normal', track);
          return;
        }
      }
      if (id.startsWith('comm_') && typeof window.playCommunitySong === 'function') {
        window.playCommunitySong(id, false, explicitDifficulty || window._selectedModalDifficulty || 'Media');
        return;
      }
      if (typeof window.autoExtractAndPlaySong === 'function') {
        const thumb = getBestTrackCover(track);
        // Pre-iniciar la extracción en segundo plano MIENTRAS el usuario elige modo de juego (ahorra 100% de espera)
        let preExtractPromise = null;
        if (typeof window.buildAndSaveAutoExtractedSong === 'function') {
          preExtractPromise = window.buildAndSaveAutoExtractedSong(
            track.title,
            track.artist || '',
            thumb,
            explicitDifficulty || window._selectedModalDifficulty || 'hard',
            null,
            track,
            false
          ).catch(() => null);
          window._inflightPianoPreExtract = { id, promise: preExtractPromise };
        }

        if (!window._modeAlreadyChosenForThisLaunch && typeof window.openGameModeSelectModal === 'function') {
          const chosenMode = await window.openGameModeSelectModal(track.title || 'PISTA', track.artist || '', false);
          if (!chosenMode) {
            if (window._activeExtractRaceCtrl) {
              try { window._activeExtractRaceCtrl.abort(); } catch (_) {}
              window._activeExtractRaceCtrl = null;
            }
            return;
          }
          if (typeof window.applySelectedGameMode === 'function') {
            window.applySelectedGameMode(chosenMode);
          }
          window._modeAlreadyChosenForThisLaunch = true;
        }
        const chosenDensity = window._selectedModalDifficulty || explicitDifficulty || 'hard';
        window.autoExtractAndPlaySong(track.title, track.artist || '', thumb, chosenDensity, id, false);
        return;
      }
      if (typeof window.playSong === 'function') {
        window.playSong(id);
      }
    },

    launchPianoForCurrentPlayerTrack() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (tr) this.launchPianoGameForTrack(tr);
    },

    launchPianoForTrackIndex(idx) {
      const tr = this.deck[idx];
      if (tr) this.launchPianoGameForTrack(tr);
    },

    // =========================================================================
    // DESPLEGABLE DE OPCIONES ESTILO SPOTIFY (#spotifyTrackOptionsSheet)
    // =========================================================================
    openTrackOptionsSheetForCurrent() {
      const tr = this.getActiveCrateTrack() || dualStreamEngine.currentTrack;
      if (tr) this.openTrackOptionsSheet(tr, { source: 'crate' });
    },

    openTrackOptionsSheetForPlayer() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (tr) this.openTrackOptionsSheet(tr, { source: 'player' });
    },

    openTrackOptionsSheetFromOpenedPlaylist(dispIdx, e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      const list = Array.isArray(this._displayedSheetTracks) ? this._displayedSheetTracks : this._openedSheetTracks;
      const tr = list?.[dispIdx];
      if (!tr) return;
      this.openTrackOptionsSheet(tr, {
        source: 'playlist_sheet',
        playlistId: this._openedSheetPlaylistId,
        playlistTitle: this._openedSheetTitle,
        origIdx: typeof tr._sheetOrigIdx === 'number' ? tr._sheetOrigIdx : dispIdx
      });
    },

    openCurrentOpenedSheetMenu(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      const first = (this._openedSheetTracks && this._openedSheetTracks[0]) || this.getActiveCrateTrack();
      this.openTrackOptionsSheet(first || {
        id: 'playlist_header',
        title: this._openedSheetTitle || 'Playlist',
        artist: `${(this._openedSheetTracks || []).length} canciones`
      }, {
        source: 'playlist_header',
        playlistId: this._openedSheetPlaylistId,
        playlistTitle: this._openedSheetTitle
      });
    },

    openTrackOptionsSheet(track, context = {}) {
      if (!track) return;
      const norm = this._normalizeTrackForVaultStorage(track);
      this._activeOptionsTrack = norm;
      this._activeOptionsContext = context || {};

      const modal = document.getElementById('spotifyTrackOptionsSheet');
      const coverEl = document.getElementById('spOptSheetCover');
      const titleEl = document.getElementById('spOptSheetTitle');
      const artistEl = document.getElementById('spOptSheetArtist');
      const listEl = document.getElementById('spOptSheetActionsList');
      if (!modal || !listEl) return;

      if (coverEl) coverEl.src = getBestTrackCover(norm);
      if (titleEl) titleEl.textContent = norm.title || 'Canción';
      if (artistEl) artistEl.textContent = norm.artist || 'Artista';

      const isFav = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(norm.id)) ||
                    dnaEngine.likes.has(String(norm.id));
      const isSongDownloaded = typeof window.isTrackDownloadedOffline === 'function' && window.isTrackDownloadedOffline(norm);
      const plId = context?.playlistId || null;
      const collectionTracksForCheck = Array.isArray(context?.collectionTracks)
        ? context.collectionTracks
        : (Array.isArray(window.currentOpenedPlaylistTracks) && window.currentOpenedPlaylistTracks.length > 0 && context?.source?.startsWith('playlist')
            ? window.currentOpenedPlaylistTracks
            : (Array.isArray(this._openedSheetTracks) && this._openedSheetTracks.length > 0 ? this._openedSheetTracks : []));
      const hasBulkDownload = Boolean(plId || (collectionTracksForCheck.length > 0 && context?.source?.startsWith('playlist')) || context?.collectionTracks);
      const isCollectionDownloaded = hasBulkDownload && typeof window.isCollectionFullyDownloadedOffline === 'function' && window.isCollectionFullyDownloadedOffline(collectionTracksForCheck);
      const bulkLabel = isCollectionDownloaded
        ? (plId === '__favorites__' ? 'Descargado · Todos Tus Me Gusta están en Descargas' : 'Descargado · Toda la lista está en Descargas')
        : (plId === '__favorites__'
            ? 'Descargar todos Tus Me Gusta (Offline)'
            : (context?.playlistTitle ? `Descargar toda la lista "${context.playlistTitle}"` : 'Descargar toda la lista (Offline)'));

      const canRemoveFromThisList = Boolean(plId && typeof context?.origIdx === 'number');

      listEl.innerHTML = `
        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('play_piano')">
          <span class="sp-opt-icon gold">${SVG_ICONS.piano}</span>
          <span class="sp-opt-label font-extrabold text-[#f3e5ab]">Jugar canción al Piano</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('open_ear_arcade')">
          <span class="sp-opt-icon" style="color:#38bdf8;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="2 12 6 12 8.5 5 12 19 15.5 8 18 12 22 12"/></svg>
          </span>
          <span class="sp-opt-label font-extrabold text-[#bae6fd]">Reto de Oido Arcade con esta cancion</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('share')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          </span>
          <span class="sp-opt-label">Compartir</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('karaoke_es')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="15" x2="11" y2="15"/><line x1="13" y1="15" x2="17" y2="15"/><line x1="7" y1="11" x2="17" y2="11"/></svg>
          </span>
          <span class="sp-opt-label">Letra · Español (Karaoke Sincronizado)</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('videoclip')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          </span>
          <span class="sp-opt-label">Ver videoclip oficial (YouTube)</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('toggle_fav')">
          <span class="sp-opt-icon ${isFav ? 'liked-heart-box' : ''}">
            ${isFav ? SVG_ICONS.heartFilled : SVG_ICONS.heartOutline}
          </span>
          <span class="sp-opt-label">${isFav ? 'Guardada en Canciones que te gustan' : 'Añadir a Canciones que te gustan'}</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('add_to_playlist')">
          <span class="sp-opt-icon">${SVG_ICONS.plus}</span>
          <span class="sp-opt-label">Añadir a lista</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('download_song')">
          <span class="sp-opt-icon ${isSongDownloaded ? 'gold' : ''}">
            ${isSongDownloaded
              ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
              : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`}
          </span>
          <span class="sp-opt-label ${isSongDownloaded ? 'text-[#f3d791] font-extrabold' : ''}">${isSongDownloaded ? 'Ya descargada' : 'Descargar canción (Guardar en Descargas)'}</span>
        </button>

        ${hasBulkDownload ? `
          <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('download_collection')">
            <span class="sp-opt-icon gold">
              ${isCollectionDownloaded
                ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
                : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="8 12 12 16 16 12"/><line x1="12" y1="8" x2="12" y2="16"/></svg>`}
            </span>
            <span class="sp-opt-label ${isCollectionDownloaded ? 'text-[#f3d791] font-extrabold' : ''}">${escapeHtmlSafe(bulkLabel)}</span>
          </button>
        ` : ''}

        ${canRemoveFromThisList ? `
          <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('remove_from_this_list')">
            <span class="sp-opt-icon">${SVG_ICONS.close}</span>
            <span class="sp-opt-label">Quitar de esta lista</span>
          </button>
        ` : ''}

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('play_next')">
          <span class="sp-opt-icon gold">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
          </span>
          <span class="sp-opt-label">Reproducir a continuación</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('add_to_queue')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
          </span>
          <span class="sp-opt-label">Añadir a la cola</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('go_to_queue')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="15" y2="18"/></svg>
          </span>
          <span class="sp-opt-label">Ir a la cola</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('go_to_artist')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          </span>
          <span class="sp-opt-label">Ir al artista · ${escapeHtmlSafe(norm.artist || 'Artista')}</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('start_radio')">
          <span class="sp-opt-icon">${SVG_ICONS.radio}</span>
          <span class="sp-opt-label">Iniciar Radio de la canción</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('share_card')">
          <span class="sp-opt-icon gold">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </span>
          <span class="sp-opt-label">Crear Tarjeta para Compartir</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('audio_studio')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>
          </span>
          <span class="sp-opt-label">Ecualizador, Velocidad y Crossfade</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('sleep_timer')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          </span>
          <span class="sp-opt-label">Temporizador de sueño</span>
        </button>

        <button type="button" class="sp-opt-row" onclick="window.DiscoverHomeApp.handleTrackOptionAction('exclude_taste')">
          <span class="sp-opt-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
          </span>
          <span class="sp-opt-label">Excluir canción de tu perfil de gustos</span>
        </button>
      `;

      modal.classList.remove('hidden');
      modal.classList.add('open');
      modal.style.display = 'flex';
    },

    closeTrackOptionsSheet() {
      const modal = document.getElementById('spotifyTrackOptionsSheet');
      if (modal) {
        modal.classList.remove('open');
        modal.classList.add('hidden');
        modal.style.display = 'none';
      }
    },

    async handleTrackOptionAction(action) {
      const tr = this._activeOptionsTrack;
      const ctx = this._activeOptionsContext || {};
      this.closeTrackOptionsSheet();
      if (!tr) return;

      if (action === 'play_piano') {
        this.closePlaylistTracksModal();
        this.launchPianoGameForTrack(tr);
      } else if (action === 'open_ear_arcade') {
        this.closePlaylistTracksModal();
        this.openEarArcade(tr);
      } else if (action === 'share') {
        const shareText = `${tr.title} - ${tr.artist}`;
        if (navigator.share) {
          navigator.share({ title: tr.title, text: `Escucha y toca "${shareText}" en Piano`, url: window.location.href }).catch(() => {});
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(shareText).catch(() => {});
          if (typeof window.showSuccessToast === 'function') window.showSuccessToast(`Copiado: ${shareText}`);
        }
      } else if (action === 'karaoke_es') {
        if (!dualStreamEngine.currentTrack || dualStreamEngine.currentTrack.id !== tr.id) {
          dualStreamEngine.playTrack(tr);
        }
        karaokeService.showTranslation = true;
        try { localStorage.setItem('piano_karaoke_translate', 'true'); } catch (_) {}
        karaokeService._syncToolbarUI();
        this.openNowPlayingModal('karaoke');
        karaokeService.ensureTranslationsForCurrent(tr).then(() => {
          if (karaokeService.currentTrackKey === karaokeService._makeKey(tr)) {
            karaokeService.renderLinesToDom();
          }
        }).catch(() => {});
      } else if (action === 'videoclip') {
        if (!dualStreamEngine.currentTrack || dualStreamEngine.currentTrack.id !== tr.id) {
          dualStreamEngine.playTrack(tr);
        }
        this.openNowPlayingModal('videoclip');
      } else if (action === 'toggle_fav') {
        const isAlreadyFav = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(tr.id)) ||
                             dnaEngine.likes.has(String(tr.id));
        if (isAlreadyFav) {
          dnaEngine.likes.delete(String(tr.id));
          dnaEngine.saveToStorage(true);
          if (typeof window.favoriteIdsSet !== 'undefined') window.favoriteIdsSet.delete(tr.id);
          if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.deleteFavorite === 'function') {
            await window.IndexedDBStorage.deleteFavorite(tr.id).catch(() => {});
          }
          if (typeof window.updateLibraryVaultBadges === 'function') window.updateLibraryVaultBadges();
          if (typeof window.renderFavoritesSubtab === 'function') window.renderFavoritesSubtab();
          if (typeof window.showSuccessToast === 'function') window.showSuccessToast(`Quitada de Tus Me Gusta: ${tr.title}`);
        } else {
          await this.saveTrackToFavoritesNormalized(tr, true);
        }
        this.renderCrateDigger();
        this.refreshCarousels();
      } else if (action === 'add_to_playlist') {
        this.openPlaylistOrQueueForTrack(tr);
      } else if (action === 'download_song') {
        if (typeof window.downloadSongToOfflineLibrary === 'function') {
          await window.downloadSongToOfflineLibrary(tr);
        }
      } else if (action === 'download_collection') {
        if (typeof window.downloadPlaylistOrFavoritesOffline === 'function') {
          const tracksToDownload = Array.isArray(ctx.collectionTracks)
            ? ctx.collectionTracks
            : (Array.isArray(this._openedSheetTracks) && this._openedSheetTracks.length > 0 ? this._openedSheetTracks : [tr]);
          await window.downloadPlaylistOrFavoritesOffline(tracksToDownload, ctx.playlistTitle || this._openedSheetTitle || 'Colección');
        }
      } else if (action === 'remove_from_this_list') {
        if (typeof ctx.origIdx === 'number') {
          await this.removeTrackFromOpenedSheet(ctx.origIdx);
        }
      } else if (action === 'play_next') {
        dualStreamEngine.playNextTrack(tr);
        if (typeof window.showSuccessToast === 'function') {
          window.showSuccessToast(`Sonará a continuación: ${tr.title}`);
        }
      } else if (action === 'add_to_queue') {
        dualStreamEngine.enqueueTrack(tr, false);
        if (typeof window.showSuccessToast === 'function') {
          window.showSuccessToast(`Añadida a la cola: ${tr.title}`);
        }
      } else if (action === 'go_to_queue') {
        this.openNowPlayingModal('vinyl');
        const drawer = document.getElementById('npQueueDrawerSection');
        if (drawer && drawer.classList.contains('hidden')) {
          this.toggleQueueDrawerInModal();
        }
      } else if (action === 'go_to_artist') {
        this.openArtistProfile(tr.artist || '', tr);
      } else if (action === 'start_radio') {
        this.startRadioFromTrack(tr);
      } else if (action === 'share_card') {
        this.openShareCard(tr);
      } else if (action === 'audio_studio') {
        this.openAudioStudio();
      } else if (action === 'sleep_timer') {
        this.openSleepTimer();
      } else if (action === 'exclude_taste') {
        dnaEngine.recordPass(tr);
        dnaEngine.putTrackOnCooldown(tr);
        dnaEngine.saveToStorage(true);
        if (typeof window.showSuccessToast === 'function') {
          window.showSuccessToast(`Excluida de tus recomendaciones por 90 días: ${tr.title}`);
        }
        if (this.getActiveCrateTrack()?.id === tr.id) {
          this._advanceToNextCard(true);
        }
        this.refreshCarousels();
      }
    },

    async openPlaylistOrQueueForTrack(track) {
      if (!track) return;
      const norm = this._normalizeTrackForVaultStorage(track);
      window._pendingCrateTrackForPlaylist = norm;
      if (typeof window.openAddToPlaylistModal === 'function') {
        if (Array.isArray(window.searchResultsCache) && !window.searchResultsCache.some(s => s && String(s.id) === String(norm.id))) {
          window.searchResultsCache.unshift(norm);
        }
        await window.openAddToPlaylistModal(norm.id);
        const listCont = document.getElementById('availablePlaylistsList');
        if (listCont && !document.getElementById('btnQuickAddQueueModal')) {
          const qBtn = document.createElement('div');
          qBtn.id = 'btnQuickAddQueueModal';
          qBtn.className = 'p-2.5 mb-2 bg-white/5 hover:bg-white/10 rounded-xl border border-[#d4af37]/40 flex items-center justify-between cursor-pointer transition';
          qBtn.innerHTML = `
            <span class="text-xs font-bold text-white flex items-center gap-2">${SVG_ICONS.plus}<span>Añadir a la Cola de Reproducción</span></span>
            <span class="text-[10px] font-bold text-[#d4af37]">COLA</span>
          `;
          qBtn.onclick = () => {
            dualStreamEngine.enqueueTrack(norm, false);
            if (typeof window.closeAddToPlaylistModal === 'function') window.closeAddToPlaylistModal();
            if (typeof window.showSuccessToast === 'function') {
              window.showSuccessToast(`Añadida a la cola: ${norm.title}`);
            }
          };
          listCont.prepend(qBtn);
        }
      }
    },

    openPlaylistOrQueueForCurrent() {
      this.openPlaylistOrQueueForTrack(this.getActiveCrateTrack());
    },

    openPlaylistOrQueueForPlayerTrack() {
      this.openPlaylistOrQueueForTrack(dualStreamEngine.currentTrack || this.getActiveCrateTrack());
    },

    openPlaylistOrQueueForTrackIndex(idx) {
      this.openPlaylistOrQueueForTrack(this.deck[idx]);
    },

    async startRadioFromTrack(seedTrack) {
      if (!seedTrack) return;
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(`Iniciando Radio: ${seedTrack.title}`);
      }

      const seedVec = dnaEngine.encodeTrackVector(seedTrack);
      const pool = this.getAllCandidatePool();

      const byCosine = pool
        .filter(t => String(t.id) !== String(seedTrack.id))
        .map(t => ({
          track: t,
          sim: dnaEngine.cosineSimilarity(seedVec, dnaEngine.encodeTrackVector(t))
        }))
        .sort((a, b) => b.sim - a.sim)
        .slice(0, 18)
        .map(x => x.track);

      const extSimilar = await graphService.fetchSimilarTracksFromGraph(seedTrack).catch(() => []);
      const mappedExt = extSimilar.slice(0, 8).map((et, i) => ({
        id: `radio_ext_${Date.now()}_${i}`,
        title: et.title,
        artist: et.artist || seedTrack.artist,
        previewUrl: et.previewUrl || '',
        artworkUrl600: et.artworkUrl600 || '',
        thumbnail: et.artworkUrl600 || './app_logo.png',
        durationSec: et.durationSec || 180,
        source: 'magic_youtube',
        _isMagicKey: true
      }));

      const radioQueue = [seedTrack, ...mappedExt.slice(0, 4), ...byCosine];
      dualStreamEngine.loadQueueAndPlay(radioQueue, 0, `Radio ${seedTrack.title}`);
    },

    startRadioFromCurrent() {
      this.startRadioFromTrack(this.getActiveCrateTrack());
    },

    startRadioFromPlayerTrack() {
      this.startRadioFromTrack(dualStreamEngine.currentTrack || this.getActiveCrateTrack());
    },

    playDailyMix() {
      const pool = this.getAllCandidatePool();
      const targetVec = dnaEngine.getEffectiveTargetVector();
      const mix = pool
        .map(t => ({ t, sc: dnaEngine.scoreTrackForRecommendation(t, targetVec) + (hasRealHttpCover(t) ? 0.25 : 0) + (Math.random() * 0.06) }))
        .sort((a, b) => b.sc - a.sc)
        .slice(0, 25)
        .map(x => x.t);

      if (mix.length > 0) {
        dualStreamEngine.loadQueueAndPlay(mix, 0, 'Mi Mix Diario');
      }
    },

    // =========================================================================
    // CARRUSELES LIMPIOS ESTILO SPOTIFY + RECOMENDACIONES DIVERSIFICADAS SIN DUPLICADOS
    // =========================================================================
    _getTrackCanonSig(tr) {
      if (!tr) return '';
      return getCanonicalSongSignature(tr.title, tr.artist, tr) || String(tr.id || '');
    },

    _getTrackNormArtist(tr) {
      if (!tr) return '';
      return tr._normArtist !== undefined ? tr._normArtist : normalizeSongPart(tr.artist || '', true);
    },

    _getUserAffinityContext(pool) {
      const highScoresObj = (typeof highscores === 'object' && highscores) ? highscores : {};
      const favSet = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet) ? window.favoriteIdsSet : new Set();
      const likedIds = new Set([...dnaEngine.likes, ...favSet, ...Object.keys(highScoresObj)]);
      const likedArtists = new Set();
      const likedTracks = [];

      if (dnaEngine.lastLikedTrack) {
        dnaEngine.lastLikedTrack.title = repairSpanishBrokenAccents(dnaEngine.lastLikedTrack.title || '');
        dnaEngine.lastLikedTrack.artist = repairSpanishBrokenAccents(dnaEngine.lastLikedTrack.artist || '');
        const na = this._getTrackNormArtist(dnaEngine.lastLikedTrack);
        if (na) likedArtists.add(na);
        likedTracks.push(dnaEngine.lastLikedTrack);
      }

      for (const tr of pool) {
        if (likedIds.has(String(tr.id))) {
          const na = this._getTrackNormArtist(tr);
          if (na) likedArtists.add(na);
          likedTracks.push(tr);
        }
      }

      return { highScoresObj, likedIds, likedArtists, likedTracks };
    },

    _pickDiverseTracks(scoredItems, count, usedSigs, maxPerArtist = 1, globalArtistCounts = null) {
      const selected = [];
      const localArtistCounts = new Map();

      // Primera pasada: máximo maxPerArtist por artista y no repetido en ningún otro carrusel
      for (const item of scoredItems) {
        if (selected.length >= count) break;
        const tr = item.t;
        if (!tr) continue;
        const sig = this._getTrackCanonSig(tr);
        if (sig && usedSigs && usedSigs.has(sig)) continue;
        const art = this._getTrackNormArtist(tr) || `unknown_${tr.id}`;
        const curArtCount = localArtistCounts.get(art) || 0;
        const globCount = globalArtistCounts ? (globalArtistCounts.get(art) || 0) : 0;
        if (curArtCount >= maxPerArtist || globCount >= 2) continue;

        selected.push(tr);
        localArtistCounts.set(art, curArtCount + 1);
        if (globalArtistCounts) globalArtistCounts.set(art, globCount + 1);
        if (sig && usedSigs) usedSigs.add(sig);
      }

      // Segunda pasada de respaldo si faltan pistas para completar el carrusel
      if (selected.length < count) {
        for (const item of scoredItems) {
          if (selected.length >= count) break;
          const tr = item.t;
          if (!tr || selected.includes(tr)) continue;
          const sig = this._getTrackCanonSig(tr);
          if (sig && usedSigs && usedSigs.has(sig)) continue;
          const art = this._getTrackNormArtist(tr) || `unknown_${tr.id}`;
          const curArtCount = localArtistCounts.get(art) || 0;
          if (curArtCount >= maxPerArtist + 1) continue;

          selected.push(tr);
          localArtistCounts.set(art, curArtCount + 1);
          if (sig && usedSigs) usedSigs.add(sig);
        }
      }

      return selected;
    },

    async refreshCarousels() {
      this._usedCarouselSigs = new Set();
      this._globalCarouselArtistCounts = new Map();
      if (window.SpotifySuite && typeof window.SpotifySuite.renderRecentlyPlayedCarousel === 'function') {
        window.SpotifySuite.renderRecentlyPlayedCarousel();
      }
      this._renderDailyMixCarousel();
      this._renderBecauseYouLikedCarousel();
      this._renderWeeklyDiscoveryCarousel();
      this._renderPianoVirtuosoCarousel();
      this._renderHighEnergyCarousel();
      this._renderHiddenGemsCarousel();
      await this._renderUserPlaylistsCarousel();
    },

    _renderDailyMixCarousel() {
      const cont = document.getElementById('carouselDailyMix');
      if (!cont) return;
      const pool = this.getAllCandidatePool();
      const targetVec = dnaEngine.getEffectiveTargetVector();
      const { likedIds, likedArtists, likedTracks } = this._getUserAffinityContext(pool);
      const dayKey = new Date().toISOString().slice(0, 10);

      // Si el usuario tiene canciones con Me Gusta / jugadas, calculamos un centroide real de su gusto
      const personalCentroid = likedTracks.length > 0
        ? dnaEngine.computePlaylistCentroidVector(likedTracks.slice(-18), 'Mi Mix Diario')
        : targetVec;

      const scored = pool
        .filter(t => !dnaEngine.isTrackOnCooldown(t) && !dnaEngine.dislikes.has(String(t.id)))
        .map(t => {
          const vec = dnaEngine.encodeTrackVector(t);
          const simTarget = dnaEngine.cosineSimilarity(targetVec, vec, false);
          const simPersonal = dnaEngine.cosineSimilarity(personalCentroid, vec, true);
          const normArt = this._getTrackNormArtist(t);
          const artistAffinity = (normArt && likedArtists.has(normArt)) ? 0.14 : 0;
          const isLiked = likedIds.has(String(t.id)) ? 0.08 : 0;
          const coverBoost = hasRealHttpCover(t) ? 0.16 : 0;
          const dailyVar = dnaEngine._stableHash01(`daily_${dayKey}_${t.id}`) * 0.11;
          const sc = (simTarget * 0.48) + (simPersonal * 0.42) + artistAffinity + isLiked + coverBoost + dailyVar;
          return { t, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      const dailyList = this._pickDiverseTracks(scored, 14, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._dailyMixList = dailyList.length > 0 ? dailyList : pool.slice(0, 12);
      cont.innerHTML = this._dailyMixList.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'dailymix')).join('');
      this._enrichCarouselCoversAsync(this._dailyMixList, 'dailymix');
    },

    _renderBecauseYouLikedCarousel() {
      const titleEl = document.getElementById('becauseYouLikedHeaderTitle');
      const cont = document.getElementById('carouselBecauseYouLiked');
      if (!cont) return;

      const pool = this.getAllCandidatePool();
      const seed = dnaEngine.lastLikedTrack ||
                   pool.find(t => dnaEngine.likes.has(String(t.id))) ||
                   pool.find(t => /bohemian rhapsody|me dediqué a perderte|vivir así es morir de amor|blinding lights/i.test(t.title)) ||
                   pool[0];

      if (!seed) return;
      seed.title = repairSpanishBrokenAccents(seed.title || '');
      seed.artist = repairSpanishBrokenAccents(seed.artist || '');
      if (titleEl) {
        titleEl.textContent = `Porque te gustó ${seed.title}`;
      }

      const seedSig = this._getTrackCanonSig(seed);
      if (seedSig && this._usedCarouselSigs) this._usedCarouselSigs.add(seedSig);

      const seedVec = dnaEngine.encodeTrackVector(seed);
      const seedNormArtist = this._getTrackNormArtist(seed);
      const seedCluster = seed._dnaCluster || 'pop_latin';

      const scored = pool
        .filter(t => String(t.id) !== String(seed.id) && !dnaEngine.dislikes.has(String(t.id)))
        .map(t => {
          const tVec = dnaEngine.encodeTrackVector(t);
          const cosSim = dnaEngine.cosineSimilarity(seedVec, tVec, true);
          const sameCluster = (t._dnaCluster === seedCluster) ? 0.10 : 0;
          const sameArtist = (seedNormArtist && this._getTrackNormArtist(t) === seedNormArtist) ? 0.18 : 0;
          const eraCloseness = Math.max(0, 0.09 - Math.abs((seedVec[2] || 0.5) - (tVec[2] || 0.5)) * 0.15);
          const coverBoost = hasRealHttpCover(t) ? 0.16 : 0;
          const tieBreak = dnaEngine._stableHash01(`because_${seed.id}_${t.id}`) * 0.08;
          return { t, sc: cosSim + sameCluster + sameArtist + eraCloseness + coverBoost + tieBreak };
        })
        .sort((a, b) => b.sc - a.sc);

      const related = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._becauseLikedList = related;
      cont.innerHTML = related.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'because')).join('');
      this._enrichCarouselCoversAsync(related, 'because');
    },

    _renderWeeklyDiscoveryCarousel() {
      const cont = document.getElementById('carouselWeeklyDiscovery');
      if (!cont) return;

      const pool = this.getAllCandidatePool();
      const targetVec = dnaEngine.getEffectiveTargetVector();
      const { highScoresObj, likedIds, likedArtists } = this._getUserAffinityContext(pool);
      const weekSeed = Math.floor(Date.now() / (1000 * 60 * 60 * 24 * 7));

      // Descubrimiento Semanal: Prioriza canciones que el usuario AÚN NO ha jugado ni guardado en favoritos
      // y artistas nuevos con alta compatibilidad musical (punto óptimo de descubrimiento 0.72–0.92)
      const scored = pool
        .filter(t => !highScoresObj[t.id] && !likedIds.has(String(t.id)) && !dnaEngine.dislikes.has(String(t.id)))
        .map(t => {
          const vec = dnaEngine.encodeTrackVector(t);
          const cosSim = dnaEngine.cosineSimilarity(targetVec, vec, false);
          // Curva campana centrada en 0.83 de afinidad para descubrir joyas afines pero frescas
          const sweetSpotDiscovery = 1 - Math.min(0.6, Math.abs(cosSim - 0.83) * 1.4);
          const normArt = this._getTrackNormArtist(t);
          const freshArtistBonus = (normArt && !likedArtists.has(normArt)) ? 0.16 : -0.05;
          const coverBoost = hasRealHttpCover(t) ? 0.18 : 0;
          const weeklyHash = dnaEngine._stableHash01(`weekly_${weekSeed}_${t.id}`) * 0.18;
          const sc = (sweetSpotDiscovery * 0.55) + (dnaEngine.scoreTrackForRecommendation(t, targetVec) * 0.35) + freshArtistBonus + coverBoost + weeklyHash;
          return { t, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      const weekly = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._weeklyDiscoveryList = weekly;
      cont.innerHTML = weekly.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'weekly')).join('');
      this._enrichCarouselCoversAsync(weekly, 'weekly');
    },

    _renderPianoVirtuosoCarousel() {
      const cont = document.getElementById('carouselPianoVirtuoso');
      if (!cont) return;
      const pool = this.getAllCandidatePool();
      const scored = pool
        .map(t => {
          const v = dnaEngine.encodeTrackVector(t);
          const notesScore = Math.min(0.22, ((Number(t.total_notes) || 320) / 1800));
          const tieBreak = dnaEngine._stableHash01(`piano_${t.id}`) * 0.09;
          const sc = v[7] * 0.68 + (1 - v[3]) * 0.28 + notesScore + (hasRealHttpCover(t) ? 0.16 : 0) + tieBreak;
          return { t, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      const list = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._pianoVirtuosoList = list;
      cont.innerHTML = list.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'piano')).join('');
      this._enrichCarouselCoversAsync(list, 'piano');
    },

    _renderHighEnergyCarousel() {
      const cont = document.getElementById('carouselHighEnergy');
      if (!cont) return;
      const pool = this.getAllCandidatePool();
      const scored = pool
        .map(t => {
          const v = dnaEngine.encodeTrackVector(t);
          const tieBreak = dnaEngine._stableHash01(`energy_${t.id}`) * 0.10;
          const sc = v[1] * 0.52 + Math.max(v[4], v[5]) * 0.42 + (hasRealHttpCover(t) ? 0.16 : 0) + tieBreak;
          return { t, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      const list = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._highEnergyList = list;
      cont.innerHTML = list.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'energy')).join('');
      this._enrichCarouselCoversAsync(list, 'energy');
    },

    _renderHiddenGemsCarousel() {
      const cont = document.getElementById('carouselHiddenGems');
      if (!cont) return;
      const pool = this.getAllCandidatePool();
      const scored = pool
        .filter(t => !dnaEngine.likes.has(String(t.id)))
        .map(t => {
          const v = dnaEngine.encodeTrackVector(t);
          const gemHash = dnaEngine._stableHash01(`gems_${t.id}`);
          const novelty = Math.abs(v[2] - 0.42) * 0.25 + (hasRealHttpCover(t) ? 0.18 : 0) + (gemHash * 0.24);
          return { t, sc: novelty + dnaEngine.scoreTrackForRecommendation(t) * 0.48 };
        })
        .sort((a, b) => b.sc - a.sc);

      const list = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);
      this._hiddenGemsList = list;
      cont.innerHTML = list.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, 'gems')).join('');
      this._enrichCarouselCoversAsync(list, 'gems');
    },

    _enrichCarouselCoversAsync(list, listType) {
      if (!Array.isArray(list)) return;
      list.slice(0, 6).forEach((tr, idx) => {
        if (!hasRealHttpCover(tr)) {
          this._ensureRealCoverForTrack(tr, `carouselCover_${listType}_${idx}`);
        }
      });
    },

    async _renderUserPlaylistsCarousel() {
      const cont = document.getElementById('carouselUserPlaylists');
      if (!cont) return;

      let playlists = [];
      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getAllPlaylists === 'function') {
        playlists = await window.IndexedDBStorage.getAllPlaylists().catch(() => []) || [];
      }

      let favsFromDb = [];
      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getAllFavorites === 'function') {
        favsFromDb = await window.IndexedDBStorage.getAllFavorites().catch(() => []) || [];
      }
      const favCount = Math.max(dnaEngine.likes.size, favsFromDb.length, (typeof window.favoriteIdsSet !== 'undefined' ? window.favoriteIdsSet.size : 0));
      const cardsHtml = [];

      cardsHtml.push(`
        <div class="spotify-carousel-card" onclick="window.DiscoverHomeApp.openLikedSongsSheetModal()">
          <div class="spotify-carousel-cover-wrap liked-gradient-cover">
            <div class="liked-cover-heart-icon">${SVG_ICONS.heartFilled}</div>
            <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.openLikedSongsSheetModal();" class="spotify-floating-piano-btn" title="Ver canciones de Tus Me Gusta">
              ${SVG_ICONS.pianoSmall}
            </button>
          </div>
          <h4 class="spotify-carousel-title">Tus Me Gusta</h4>
          <p class="spotify-carousel-artist">${favCount} canciones · Teclas de piano</p>
        </div>
      `);

      for (const pl of playlists) {
        if (!pl) continue;
        const firstTrack = Array.isArray(pl.tracks) && pl.tracks[0] ? pl.tracks[0] : null;
        const cover = firstTrack ? getBestTrackCover(firstTrack) : './app_logo.png';
        const safeId = String(pl.id || '').replace(/'/g, "\\'");
        cardsHtml.push(`
          <div class="spotify-carousel-card" onclick="window.DiscoverHomeApp.openUserPlaylistSheetModal('${safeId}')">
            <div class="spotify-carousel-cover-wrap">
              <img src="${cover}" onerror="this.onerror=null; this.src='./app_logo.png';" class="spotify-carousel-cover-img" alt="" loading="lazy">
              <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.startPlaylistDiscoverySwipeMode('${safeId}');" class="spotify-floating-piano-btn" title="Descubrir canciones para esta playlist en modo Swipe">
                ${SVG_ICONS.sparkles}
              </button>
            </div>
            <h4 class="spotify-carousel-title">${escapeHtmlSafe(pl.title || 'Playlist')}</h4>
            <p class="spotify-carousel-artist">${(pl.tracks || []).length} canciones · Abrir</p>
          </div>
        `);
      }

      cardsHtml.push(`
        <div class="spotify-carousel-card" onclick="switchMainTab('library'); switchLibrarySubtab('playlists'); createNewEmptyPlaylistPrompt();">
          <div class="spotify-carousel-cover-wrap new-playlist-cover">
            <div class="new-playlist-plus-icon">${SVG_ICONS.plus}</div>
          </div>
          <h4 class="spotify-carousel-title">Crear playlist</h4>
          <p class="spotify-carousel-artist">Nueva colección</p>
        </div>
      `);

      cont.innerHTML = cardsHtml.join('');
      this._renderDynamicPlaylistRecCarousels(playlists);
    },

    _renderDynamicPlaylistRecCarousels(playlists = []) {
      const dynCont = document.getElementById('dynamicPlaylistRecsContainer');
      if (!dynCont) return;

      this._dynamicPlaylistCarouselsMap = {};
      const pool = this.getAllCandidatePool();
      const validPlaylists = playlists.filter(p => p && p.id && p.title).slice(0, 4);

      if (validPlaylists.length === 0) {
        dynCont.innerHTML = '';
        return;
      }

      const sectionsHtml = validPlaylists.map((pl, pIdx) => {
        const safeId = String(pl.id).replace(/'/g, "\\'");
        const listKey = `plrec_${pIdx}`;
        const plTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
        const centroid = dnaEngine.computePlaylistCentroidVector(plTracks, pl.title || '');

        const scored = pool
          .filter(t => !this.isTrackAlreadyInList(t, plTracks) && !dnaEngine.isTrackOnCooldown(t))
          .map(t => ({
            t,
            sc: dnaEngine.scoreTrackForPlaylist(t, pl, centroid) + (hasRealHttpCover(t) ? 0.18 : 0) + (dnaEngine._stableHash01(`pl_${pl.id}_${t.id}`) * 0.08)
          }))
          .sort((a, b) => b.sc - a.sc);

        const recs = this._pickDiverseTracks(scored, 12, this._usedCarouselSigs, 1, this._globalCarouselArtistCounts);

        this._dynamicPlaylistCarouselsMap[listKey] = recs;
        setTimeout(() => this._enrichCarouselCoversAsync(recs, listKey), 30);

        return `
          <div class="discover-carousel-section">
            <div class="discover-carousel-header">
              <div class="min-w-0 flex-1 pr-2">
                <h3 class="discover-carousel-title truncate">Para "${escapeHtmlSafe(pl.title)}"</h3>
                <p class="text-[11px] text-gray-400 truncate">Basadas en las ${plTracks.length} canciones de tu playlist</p>
              </div>
              <button type="button" onclick="window.DiscoverHomeApp.startPlaylistDiscoverySwipeMode('${safeId}')" class="discover-playlist-swipe-cta cursor-pointer">
                ${SVG_ICONS.sparkles}
                <span>Descubrir</span>
              </button>
            </div>
            <div class="discover-carousel-scroll">
              ${recs.map((tr, idx) => this._buildSmartCarouselCardHtml(tr, idx, listKey)).join('')}
            </div>
          </div>
        `;
      });

      dynCont.innerHTML = sectionsHtml.join('');
    },

    _buildSmartCarouselCardHtml(tr, idx, listType) {
      if (idx < 4) dualStreamEngine.warmTracks([tr]);
      const cover = getBestTrackCover(tr);
      const safeTitleAttr = escapeHtmlSafe(tr.title).replace(/'/g, "\\'");
      const safeArtistAttr = escapeHtmlSafe(tr.artist).replace(/'/g, "\\'");
      return `
        <div class="spotify-carousel-card" onclick="window.DiscoverHomeApp.playFromCarousel('${listType}', ${idx})">
          <div class="spotify-carousel-cover-wrap">
            <img id="carouselCover_${listType}_${idx}" src="${cover}" onload="if(this.naturalWidth>0 && this.naturalWidth<=120){ window.DiscoverHomeApp && window.DiscoverHomeApp.handleBrokenYtThumb(this, '${safeTitleAttr}', '${safeArtistAttr}'); }" onerror="this.onerror=null; this.src='./app_logo.png';" class="spotify-carousel-cover-img" alt="" loading="lazy">
            <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.launchPianoFromCarousel('${listType}', ${idx})" class="spotify-floating-piano-btn" title="Jugar al piano">
              ${SVG_ICONS.pianoSmall}
            </button>
          </div>
          <h4 class="spotify-carousel-title">${escapeHtmlSafe(tr.title)}</h4>
          <p class="spotify-carousel-artist">${escapeHtmlSafe(tr.artist)}</p>
        </div>
      `;
    },

    _getCarouselArrayByType(listType) {
      if (listType === 'recent' && window.SpotifySuite && typeof window.SpotifySuite.getRecentTracks === 'function') {
        return window.SpotifySuite.getRecentTracks();
      }
      if (listType === 'dailymix') return this._dailyMixList;
      if (listType === 'because') return this._becauseLikedList;
      if (listType === 'weekly') return this._weeklyDiscoveryList;
      if (listType === 'piano') return this._pianoVirtuosoList;
      if (listType === 'energy') return this._highEnergyList;
      if (listType === 'gems') return this._hiddenGemsList;
      if (this._dynamicPlaylistCarouselsMap && this._dynamicPlaylistCarouselsMap[listType]) {
        return this._dynamicPlaylistCarouselsMap[listType];
      }
      return [];
    },

    playFromCarousel(listType, idx) {
      const arr = this._getCarouselArrayByType(listType);
      if (!Array.isArray(arr) || !arr[idx]) return;
      dualStreamEngine.loadQueueAndPlay(arr, idx, '');
    },

    launchPianoFromCarousel(listType, idx) {
      const arr = this._getCarouselArrayByType(listType);
      if (!Array.isArray(arr) || !arr[idx]) return;
      this.launchPianoGameForTrack(arr[idx]);
    },

    // =========================================================================
    // CUADRÍCULA LIMPIA DE TOPS 100 OFICIALES EN VIVO (SIN TEXTO DUPLICADO)
    // =========================================================================
    _liveChartsCatalogCache: null,

    async renderLiveTopPlaylistsGrid() {
      const grid = document.getElementById('discoverSearchResultsGrid');
      if (!grid) return;
      grid.className = 'spotify-top-charts-grid';

      const defaultCharts = [
        { id: 'top_100_es', title: 'Top 50 España', gradient: 'linear-gradient(135deg, #b91c1c 0%, #d97706 55%, #111827 100%)' },
        { id: 'top_100_global', title: 'Top 50 Global', gradient: 'linear-gradient(135deg, #047857 0%, #0ea5e9 55%, #0f172a 100%)' },
        { id: 'top_pop_hits', title: 'Éxitos Pop Hoy', gradient: 'linear-gradient(135deg, #be185d 0%, #8b5cf6 55%, #0f172a 100%)' },
        { id: 'top_latin_urban', title: 'Urbano & Latino', gradient: 'linear-gradient(135deg, #ea580c 0%, #eab308 55%, #111827 100%)' },
        { id: 'top_rock_alt', title: 'Rock & Alternativo', gradient: 'linear-gradient(135deg, #7f1d1d 0%, #374151 55%, #090a0f 100%)' },
        { id: 'top_dance_electronic', title: 'Dance & Club', gradient: 'linear-gradient(135deg, #1d4ed8 0%, #06b6d4 55%, #090a0f 100%)' },
        { id: 'top_hiphop_rnb', title: 'Hip-Hop & R&B', gradient: 'linear-gradient(135deg, #6d28d9 0%, #4f46e5 55%, #090a0f 100%)' },
        { id: 'top_classical_piano', title: 'Piano & Clásica', gradient: 'linear-gradient(135deg, #92400e 0%, #d4af37 55%, #090a0f 100%)' }
      ];

      const renderCards = (chartsList) => {
        grid.className = 'spotify-top-charts-grid';
        grid.innerHTML = chartsList.map(ch => {
          const safeId = String(ch.id || '').replace(/'/g, "\\'");
          const safeTitle = String(ch.title || 'Top Oficial').replace(/'/g, "\\'");
          const coverImg = ch.coverUrl
            ? `<img src="${escapeHtmlSafe(ch.coverUrl)}" onerror="this.style.display='none'" class="spotify-chart-card-bg-img" alt="" loading="lazy">`
            : '';
          return `
            <div onclick="window.DiscoverHomeApp.openLiveChartPlaylist('${safeId}', '${safeTitle}')" class="spotify-chart-card" style="background: ${ch.gradient || 'linear-gradient(135deg, #1f2937, #090a0f)'};">
              ${coverImg}
              <div class="spotify-chart-card-top" style="justify-content:flex-end;">
                <div class="spotify-chart-play-circle">
                  ${SVG_ICONS.play}
                </div>
              </div>
              <div class="spotify-chart-card-bottom">
                <h4 class="spotify-chart-title">${escapeHtmlSafe(ch.title)}</h4>
              </div>
            </div>
          `;
        }).join('');
      };

      if (this._liveChartsCatalogCache && this._liveChartsCatalogCache.length > 0) {
        renderCards(this._liveChartsCatalogCache);
        return;
      }

      // Revisar caché persistente local (6 horas) para evitar peticiones redundantes a Render al iniciar
      try {
        const rawCached = localStorage.getItem('beatstar_top_playlists_cache_v1');
        if (rawCached) {
          const parsed = JSON.parse(rawCached);
          if (parsed && Array.isArray(parsed.playlists) && parsed.playlists.length > 0 && (Date.now() - Number(parsed.ts || 0)) < 6 * 3600 * 1000) {
            this._liveChartsCatalogCache = parsed.playlists;
            renderCards(parsed.playlists);
            return;
          }
        }
      } catch (_) {}

      renderCards(defaultCharts);

      try {
        const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
        const resp = await fetch(`${baseUrl}/api/v1/charts/top-playlists`);
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data?.playlists) && data.playlists.length > 0) {
            this._liveChartsCatalogCache = data.playlists;
            try { localStorage.setItem('beatstar_top_playlists_cache_v1', JSON.stringify({ ts: Date.now(), playlists: data.playlists })); } catch (_) {}
            const input = document.getElementById('discoverPlaylistSearchInput');
            if (!input || !input.value.trim()) {
              renderCards(data.playlists);
            }
          }
        }
      } catch (_) {}
    },

    async openLiveChartPlaylist(chartId, chartTitle = 'Top 50') {
      const baseUrl = typeof window.getApiBaseUrl === 'function' ? window.getApiBaseUrl() : '';
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(`Cargando ${chartTitle} en directo...`);
      }

      let tracks = [];
      let resolvedTitle = chartTitle;
      const cacheKey = `beatstar_top_chart_tracks_v1_${chartId}`;

      // 0. Caché local (3 horas) -> 0ms y 0 bytes de Render
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0 && (Date.now() - Number(parsed.ts || 0)) < 3 * 3600 * 1000) {
            tracks = parsed.tracks;
            if (parsed.title) resolvedTitle = parsed.title;
          }
        }
      } catch (_) {}

      // 1. Directo en cliente (0 bytes de Render) vía Apple Music RSS para Top España / Global
      if (tracks.length === 0 && (chartId.includes('es') || chartId.includes('global') || chartId.includes('us') || chartId.includes('top50'))) {
        try {
          const country = chartId.includes('es') ? 'es' : 'us';
          const rssUrl = `https://itunes.apple.com/${country}/rss/topsongs/limit=50/json`;
          const ctrlRss = new AbortController();
          const tidRss = setTimeout(() => ctrlRss.abort(), 2800);
          const r = await fetch(rssUrl, { signal: ctrlRss.signal });
          clearTimeout(tidRss);
          if (r.ok) {
            const d = await r.json();
            const entries = d?.feed?.entry || [];
            tracks = entries.map((e, i) => {
              const title = e?.['im:name']?.label || 'Canción';
              const artist = e?.['im:artist']?.label || 'Artista';
              const imgs = e?.['im:image'] || [];
              const rawImg = imgs[imgs.length - 1]?.label || '';
              const cover = rawImg ? rawImg.replace(/\d+x\d+bb/g, '600x600bb') : './app_logo.png';
              return {
                id: `itunes_chart_${chartId}_${i}`,
                title,
                artist,
                thumbnail: cover,
                cover_url: cover,
                artworkUrl600: cover,
                durationSec: 195,
                source: 'live_chart'
              };
            });
            if (tracks.length > 0) {
              try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), title: resolvedTitle, tracks })); } catch (_) {}
            }
          }
        } catch (_) {}
      }

      // 2. Respaldo servidor si el chart es específico o Apple RSS falló
      if (tracks.length === 0) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 4500);
          const resp = await fetch(`${baseUrl}/api/v1/charts/top-playlist-tracks?id=${encodeURIComponent(chartId)}`, {
            signal: ctrl.signal
          });
          clearTimeout(tid);
          if (resp.ok) {
            const data = await resp.json();
            if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
              tracks = data.tracks;
              if (data.title) resolvedTitle = data.title;
              try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), title: resolvedTitle, tracks: tracks.slice(0, 80) })); } catch (_) {}
            }
          }
        } catch (_) {}
      }

      if (tracks.length === 0) {
        const pool = this.getAllCandidatePool();
        tracks = pool.slice(0, 50);
      }

      const previewPlObj = {
        id: `live_chart_${chartId}`,
        title: resolvedTitle,
        item_count: tracks.length,
        tracks: tracks.map((t, i) => ({
          ...t,
          id: t.id || t.videoId || `chart_${chartId}_${i}`,
          videoId: t.videoId || (/^[a-zA-Z0-9_-]{11}$/.test(String(t.id || '').replace(/^magic_yt_|^yt_/, '')) ? String(t.id || '').replace(/^magic_yt_|^yt_/, '') : ''),
          thumbnail: t.thumbnail || t.cover_url || t.artworkUrl600 || './app_logo.png'
        })),
        source: 'live_chart',
        createdAt: Date.now(),
        _isUnsavedPreview: true
      };

      if (typeof window.openPlaylistDetailView === 'function') {
        await window.openPlaylistDetailView(previewPlObj.id, previewPlObj);
        return;
      }

      this._openTracksSheetModal({
        title: resolvedTitle,
        subtitle: `${tracks.length} canciones`,
        tracks,
        playlistId: null,
        kicker: 'RANKING OFICIAL'
      });
    },

    // =========================================================================
    // MODAL DE PLAYLIST Y FAVORITOS CON TECLAS DE PIANO REALES (.piano-key-row)
    // =========================================================================
    _sheetFilterQuery: '',
    _sheetSortMode: 'custom',
    _sheetEditMode: false,

    async openLikedSongsSheetModal() {
      if (typeof window.switchMainTab === 'function' && typeof window.switchLibrarySubtab === 'function') {
        window.switchMainTab('library');
        window.switchLibrarySubtab('favorites');
        return;
      }
      const pool = this.getAllCandidatePool();
      let favTracks = pool.filter(t => dnaEngine.likes.has(String(t.id)) || (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(t.id)));
      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getAllFavorites === 'function') {
        const dbFavs = await window.IndexedDBStorage.getAllFavorites().catch(() => []) || [];
        for (const f of dbFavs) {
          if (f && f.title && !this.isTrackAlreadyInList(f, favTracks)) {
            favTracks.unshift(f);
          }
        }
      }
      this._openTracksSheetModal({
        title: 'Tus Me Gusta',
        subtitle: `${favTracks.length} canciones`,
        tracks: favTracks,
        playlistId: '__favorites__',
        kicker: 'FAVORITOS'
      });
    },

    async openUserPlaylistTracksModal(playlistId) {
      return this.openUserPlaylistSheetModal(playlistId);
    },

    async openUserPlaylistSheetModal(playlistId) {
      if (typeof window.openPlaylistDetailView === 'function') {
        await window.openPlaylistDetailView(playlistId);
        return;
      }
      if (typeof window.IndexedDBStorage === 'undefined' || typeof window.IndexedDBStorage.getPlaylist !== 'function') return;
      const pl = await window.IndexedDBStorage.getPlaylist(playlistId).catch(() => null);
      if (!pl) return;
      const mapped = (pl.tracks || []).map((t, i) => {
        const cleanCandVid = String(t.videoId || '').replace(/^magic_yt_|^yt_/, '').trim() ||
          (/^(magic_yt_|yt_)?[A-Za-z0-9_-]{11}$/.test(String(t.id || '').trim()) ? String(t.id || '').replace(/^magic_yt_|^yt_/, '').trim() : '');
        const meta = cleanCandVid ? resolveCuratedTrackMeta(cleanCandVid, t.title, t.artist || 'Artista') : null;
        return {
          ...t,
          id: (meta && meta.isPlaceholder) ? meta.id : (t.id || `pl_tr_${Date.now()}_${i}`),
          videoId: (meta && meta.isPlaceholder) ? '' : (meta ? meta.videoId : (t.videoId || '')),
          _isPlaceholderVid: Boolean(meta && meta.isPlaceholder),
          thumbnail: (meta && meta.isPlaceholder) ? './app_logo.png' : (t.thumbnail || t.cover_url || (meta && meta.thumbnail) || './app_logo.png')
        };
      });
      this._openTracksSheetModal({
        title: pl.title || 'Playlist',
        subtitle: `${mapped.length} canciones`,
        tracks: mapped,
        playlistId: pl.id,
        kicker: 'PLAYLIST'
      });
    },

    _openTracksSheetModal({ title, subtitle, tracks, playlistId, kicker = 'PLAYLIST' }) {
      this._openedSheetTracks = Array.isArray(tracks) ? tracks.map((t, i) => ({ ...t, _sheetOrigIdx: i })) : [];
      this._openedSheetTitle = title || 'Playlist';
      this._openedSheetPlaylistId = playlistId || null;
      this._sheetFilterQuery = '';
      this._sheetSortMode = 'custom';
      this._sheetEditMode = false;

      const modal = document.getElementById('spotifyPlaylistSheetModal');
      const titleEl = document.getElementById('plSheetTitle');
      const subEl = document.getElementById('plSheetSubtitle');
      const kickerEl = document.getElementById('plSheetTypeKicker');
      const coverEl = document.getElementById('plSheetCoverImg');
      const discoverBtn = document.getElementById('plSheetDiscoverBtn');
      const editBtn = document.getElementById('plSheetEditBtn');
      const editBtnLabel = document.getElementById('plSheetEditBtnLabel');
      const renameBtn = document.getElementById('plSheetRenameBtn');
      const deletePlBtn = document.getElementById('plSheetDeletePlBtn');
      const searchInp = document.getElementById('plSheetSearchInput');
      const sortSel = document.getElementById('plSheetSortSelect');
      if (!modal) return;

      const isUserPlaylist = Boolean(playlistId && playlistId !== '__favorites__');
      const isEditable = Boolean(playlistId);

      if (titleEl) titleEl.textContent = this._openedSheetTitle;
      if (subEl) subEl.textContent = subtitle || `${this._openedSheetTracks.length} canciones`;
      if (kickerEl) kickerEl.textContent = kicker;
      if (coverEl) {
        coverEl.src = this._openedSheetTracks[0] ? getBestTrackCover(this._openedSheetTracks[0]) : './app_logo.png';
      }
      if (searchInp) searchInp.value = '';
      if (sortSel) sortSel.value = 'custom';
      if (discoverBtn) discoverBtn.classList.toggle('hidden', !isUserPlaylist);
      if (editBtn) {
        editBtn.classList.toggle('hidden', !isEditable);
        editBtn.classList.remove('active-edit');
      }
      if (editBtnLabel) editBtnLabel.textContent = 'Editar';
      if (renameBtn) renameBtn.classList.toggle('hidden', !isUserPlaylist);
      if (deletePlBtn) deletePlBtn.classList.toggle('hidden', !isUserPlaylist);

      this.renderOpenedSheetTracksList();
      modal.classList.add('open');
    },

    onPlaylistSheetFilterInput(val) {
      this._sheetFilterQuery = String(val || '').trim();
      this.renderOpenedSheetTracksList();
    },

    onPlaylistSheetSortChange(sortMode) {
      this._sheetSortMode = sortMode || 'custom';
      this.renderOpenedSheetTracksList();
    },

    togglePlaylistSheetEditMode() {
      this._sheetEditMode = !this._sheetEditMode;
      const editBtn = document.getElementById('plSheetEditBtn');
      const editBtnLabel = document.getElementById('plSheetEditBtnLabel');
      if (editBtn) editBtn.classList.toggle('active-edit', this._sheetEditMode);
      if (editBtnLabel) editBtnLabel.textContent = this._sheetEditMode ? 'Listo' : 'Editar';
      this.renderOpenedSheetTracksList();
    },

    getFilteredAndSortedSheetTracks() {
      let arr = [...(this._openedSheetTracks || [])];
      const q = this._sheetFilterQuery.toLowerCase();
      if (q) {
        arr = arr.filter(t => `${t.title || ''} ${t.artist || ''}`.toLowerCase().includes(q));
      }
      if (this._sheetSortMode === 'title') {
        arr.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
      } else if (this._sheetSortMode === 'artist') {
        arr.sort((a, b) => String(a.artist || '').localeCompare(String(b.artist || '')));
      } else if (this._sheetSortMode === 'recent') {
        arr.sort((a, b) => (Number(b.addedAt) || b._sheetOrigIdx || 0) - (Number(a.addedAt) || a._sheetOrigIdx || 0));
      }
      return arr;
    },

    renderOpenedSheetTracksList() {
      const listCont = document.getElementById('plSheetTracksList') || document.getElementById('plSheetTracksContainer');
      const subEl = document.getElementById('plSheetSubtitle');
      if (!listCont) return;

      if (subEl) {
        subEl.textContent = `${this._openedSheetTracks.length} canciones`;
      }

      if (this._openedSheetTracks.length === 0) {
        listCont.innerHTML = `
          <div class="p-6 text-center text-xs text-gray-400">
            Esta lista está vacía. Pulsa <b>Añadir más</b> arriba para descubrir canciones deslizando a la derecha.
          </div>
        `;
        return;
      }

      const displayed = this.getFilteredAndSortedSheetTracks();
      this._displayedSheetTracks = displayed;
      dualStreamEngine.warmTracks(displayed.slice(0, 32));

      if (displayed.length === 0) {
        listCont.innerHTML = `<div class="p-6 text-center text-xs text-gray-400">Ninguna canción coincide con tu búsqueda.</div>`;
        return;
      }

      if (Array.isArray(window.searchResultsCache)) {
        for (const tr of displayed) {
          if (tr && tr.id && !window.searchResultsCache.some(s => s && String(s.id) === String(tr.id))) {
            window.searchResultsCache.push(tr);
          }
        }
      }

      const isUserPl = Boolean(this._openedSheetPlaylistId && this._openedSheetPlaylistId !== '__favorites__');
      const diffs = [
        { label: 'Fácil', key: 'easy', stars: '★' },
        { label: 'Media', key: 'medium', stars: '★★' },
        { label: 'Difícil', key: 'hard', stars: '★★★' },
        { label: 'Extrema', key: 'extreme', stars: '★★★★' }
      ];

      listCont.className = 'spotify-sheet-tracks-scroll piano-keyboard-bed px-2 py-2 space-y-1.5';
      listCont.innerHTML = displayed.map((tr, dispIdx) => {
        const origIdx = typeof tr._sheetOrigIdx === 'number' ? tr._sheetOrigIdx : dispIdx;
        const thumb = getBestTrackCover(tr);
        const isCurrent = Boolean(dualStreamEngine.currentTrack && areSameCanonicalSong(dualStreamEngine.currentTrack, tr));
        const safeTitleAttr = escapeHtmlSafe(tr.title || '').replace(/'/g, "\\'");
        const safeArtistAttr = escapeHtmlSafe(tr.artist || '').replace(/'/g, "\\'");
        const accordionId = `plSheetPianoAcc_${dispIdx}`;

        return `
          <div class="piano-key-row flex flex-col mb-1.5" id="plSheetKeyRow_${dispIdx}">
            <div class="relative flex items-stretch w-full">
              <!-- TECLA BLANCA DE MARFIL IDÉNTICA A MI BIBLIOTECA -> PLAYLISTS -->
              <div onclick="window.DiscoverHomeApp.toggleSheetPianoKeyAccordion(${dispIdx})" class="piano-white-key flex-1 flex items-center gap-2.5 cursor-pointer select-none min-w-0 ${isCurrent ? 'ring-2 ring-[#d4af37]' : ''}">
                <!-- Portada 60x60 a la izquierda con botón de escuchar canción -->
                <div onclick="event.stopPropagation(); window.DiscoverHomeApp.playSongFromOpenedSheet(${dispIdx});" class="piano-key-thumb song-thumb-preview-wrap relative flex-shrink-0 cursor-pointer" title="Escuchar canción">
                  <img id="plSheetTrackCover_${dispIdx}" src="${thumb}" onload="if(this.naturalWidth>0 && this.naturalWidth<=120){ window.DiscoverHomeApp && window.DiscoverHomeApp.handleBrokenYtThumb(this, '${safeTitleAttr}', '${safeArtistAttr}'); }" onerror="this.onerror=null; this.src='./app_logo.png';" class="w-full h-full object-cover" alt="" loading="lazy">
                  <div class="song-thumb-preview-overlay">
                    <span class="thumb-preview-icon text-white text-xs font-bold">${isCurrent && dualStreamEngine.isPlaying() ? '❚❚' : '▶'}</span>
                  </div>
                </div>

                <!-- Título y Artista sobre el marfil con tipografía oscura de alto contraste -->
                <div class="flex-1 min-w-0 py-1.5 pr-1">
                  <div class="flex items-center gap-1.5">
                    <span class="px-1.5 py-0.5 rounded bg-[#2a1f18] text-[#f3e5ab] text-[8px] font-extrabold uppercase tracking-wider flex-shrink-0">#${dispIdx + 1}</span>
                    <h4 class="font-serif font-bold text-[#17131d] text-[13px] leading-tight truncate">${escapeHtmlSafe(tr.title || 'Canción')}</h4>
                  </div>
                  <p class="text-[11px] font-semibold text-[#5a422d] truncate mt-0.5">${escapeHtmlSafe(tr.artist || 'Artista')}</p>
                </div>

                <!-- Botón ••• o Controles de Edición a la derecha dentro de la tecla blanca -->
                <div class="flex items-center gap-1 pr-1 flex-shrink-0" onclick="event.stopPropagation();">
                  ${this._sheetEditMode ? `
                    ${isUserPl && this._sheetSortMode === 'custom' && !this._sheetFilterQuery ? `
                      <button type="button" onclick="window.DiscoverHomeApp.moveTrackInOpenedSheet(${origIdx}, -1)" class="w-6 h-6 rounded bg-stone-800/80 text-[#f3e5ab] text-[10px] font-bold flex items-center justify-center" title="Subir">▲</button>
                      <button type="button" onclick="window.DiscoverHomeApp.moveTrackInOpenedSheet(${origIdx}, 1)" class="w-6 h-6 rounded bg-stone-800/80 text-[#f3e5ab] text-[10px] font-bold flex items-center justify-center" title="Bajar">▼</button>
                    ` : ''}
                    <button type="button" onclick="window.DiscoverHomeApp.removeTrackFromOpenedSheet(${origIdx})" class="w-6 h-6 rounded bg-red-700 text-white text-[10px] font-bold flex items-center justify-center" title="Quitar">✕</button>
                  ` : `
                    <button type="button" onclick="window.DiscoverHomeApp.openTrackOptionsSheetFromOpenedPlaylist(${dispIdx}, event)" class="w-7 h-7 rounded-full bg-stone-900/10 hover:bg-stone-900/20 flex items-center justify-center text-[#2c1d12] flex-shrink-0 cursor-pointer" title="Opciones / Descargar">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
                    </button>
                  `}
                </div>
              </div>

              <!-- TECLA NEGRA DE ÉBANO A LA DERECHA (48px, ▶ JUGAR AL PIANO) -->
              <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.playPianoFromOpenedSheet(${dispIdx});" class="piano-black-play-key" title="Jugar al piano">
                <span class="play-arrow-gold">▶</span>
              </button>
            </div>

            <!-- ACORDEÓN DE MADERA CON LAS 4 DIFICULTADES EN UNA FILA -->
            <div id="${accordionId}" class="piano-soundboard-accordion px-3">
              <div class="pt-2.5 pb-2.5">
                <div class="flex items-center justify-between mb-1.5">
                  <span class="text-[9px] uppercase tracking-widest text-[#d4af37] font-bold">Selecciona Dificultad para Jugar</span>
                  <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.openTrackOptionsSheetFromOpenedPlaylist(${dispIdx}, event)" class="text-[10px] text-amber-200 hover:text-white font-bold underline">Opciones / Descargar</button>
                </div>
                <div style="display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:6px;">
                  ${diffs.map(d => `
                    <button type="button" onclick="event.stopPropagation(); window.DiscoverHomeApp.playPianoFromOpenedSheet(${dispIdx}, '${d.key}')" class="py-1.5 px-1 rounded-lg bg-white/5 hover:bg-[#d4af37]/25 border border-[#d4af37]/35 text-center transition cursor-pointer">
                      <div class="text-[9px] text-[#f3e5ab] font-black">${d.stars}</div>
                      <div class="text-[10px] text-white font-bold truncate">${d.label}</div>
                    </button>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');

      displayed.slice(0, 14).forEach((tr, i) => {
        if (!hasRealHttpCover(tr)) {
          this._ensureRealCoverForTrack(tr, `plSheetTrackCover_${i}`);
        }
      });
    },

    toggleSheetPianoKeyAccordion(dispIdx) {
      const acc = document.getElementById(`plSheetPianoAcc_${dispIdx}`);
      if (!acc) return;
      const wasOpen = acc.classList.contains('open');
      document.querySelectorAll('[id^="plSheetPianoAcc_"]').forEach(el => {
        el.classList.remove('open');
        el.style.maxHeight = '0px';
      });
      if (!wasOpen) {
        acc.classList.add('open');
        acc.style.maxHeight = '160px';
      }
    },

    async moveTrackInOpenedSheet(origIdx, delta) {
      if (!this._openedSheetPlaylistId || this._openedSheetPlaylistId === '__favorites__') return;
      const targetIdx = origIdx + delta;
      if (targetIdx < 0 || targetIdx >= this._openedSheetTracks.length) return;
      const temp = this._openedSheetTracks[origIdx];
      this._openedSheetTracks[origIdx] = this._openedSheetTracks[targetIdx];
      this._openedSheetTracks[targetIdx] = temp;
      this._openedSheetTracks.forEach((t, i) => { t._sheetOrigIdx = i; });
      await this._persistOpenedSheetPlaylistTracks();
      this.renderOpenedSheetTracksList();
    },

    async removeTrackFromOpenedSheet(origIdx) {
      const removed = this._openedSheetTracks[origIdx];
      if (!removed) return;
      this._openedSheetTracks.splice(origIdx, 1);
      this._openedSheetTracks.forEach((t, i) => { t._sheetOrigIdx = i; });

      if (this._openedSheetPlaylistId === '__favorites__') {
        dnaEngine.likes.delete(String(removed.id));
        dnaEngine.saveToStorage(true);
        if (typeof window.favoriteIdsSet !== 'undefined') window.favoriteIdsSet.delete(removed.id);
        if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.deleteFavorite === 'function') {
          await window.IndexedDBStorage.deleteFavorite(removed.id).catch(() => {});
        }
        if (typeof window.updateLibraryVaultBadges === 'function') window.updateLibraryVaultBadges();
        if (typeof window.renderFavoritesSubtab === 'function') window.renderFavoritesSubtab();
      } else if (this._openedSheetPlaylistId) {
        await this._persistOpenedSheetPlaylistTracks();
      }
      this.renderOpenedSheetTracksList();
      this.refreshCarousels();
    },

    async _persistOpenedSheetPlaylistTracks() {
      if (!this._openedSheetPlaylistId || this._openedSheetPlaylistId === '__favorites__') return;
      if (typeof window.IndexedDBStorage === 'undefined' || typeof window.IndexedDBStorage.getPlaylist !== 'function') return;
      try {
        const pl = await window.IndexedDBStorage.getPlaylist(this._openedSheetPlaylistId);
        if (!pl) return;
        pl.tracks = this._openedSheetTracks.map(t => {
          const copy = { ...t };
          delete copy._sheetOrigIdx;
          return copy;
        });
        pl.item_count = pl.tracks.length;
        await window.IndexedDBStorage.putPlaylist(pl);
        if (this.targetPlaylistObj && String(this.targetPlaylistObj.id) === String(pl.id)) {
          this.targetPlaylistObj = pl;
        }
        if (typeof window.renderPlaylistsSubtab === 'function') {
          window.renderPlaylistsSubtab();
        }
      } catch (_) {}
    },

    async renameOpenedSheetPlaylist() {
      if (!this._openedSheetPlaylistId || this._openedSheetPlaylistId === '__favorites__') return;
      const nextName = prompt('Nuevo nombre para la playlist:', this._openedSheetTitle);
      if (!nextName || !nextName.trim()) return;
      this._openedSheetTitle = nextName.trim();
      const titleEl = document.getElementById('plSheetTitle');
      if (titleEl) titleEl.textContent = this._openedSheetTitle;
      try {
        const pl = await window.IndexedDBStorage.getPlaylist(this._openedSheetPlaylistId);
        if (pl) {
          pl.title = this._openedSheetTitle;
          await window.IndexedDBStorage.putPlaylist(pl);
          this.refreshCarousels();
          if (typeof window.renderPlaylistsSubtab === 'function') window.renderPlaylistsSubtab();
        }
      } catch (_) {}
    },

    async deleteOpenedSheetPlaylist() {
      if (!this._openedSheetPlaylistId || this._openedSheetPlaylistId === '__favorites__') return;
      if (!confirm(`¿Eliminar la playlist "${this._openedSheetTitle}"?`)) return;
      try {
        if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.deletePlaylist === 'function') {
          await window.IndexedDBStorage.deletePlaylist(this._openedSheetPlaylistId);
        }
        if (this.targetPlaylistId === this._openedSheetPlaylistId) {
          this.clearSwipeTargetPlaylist();
        }
        this.closePlaylistTracksModal();
        this.refreshCarousels();
        if (typeof window.renderPlaylistsSubtab === 'function') window.renderPlaylistsSubtab();
        if (typeof window.showSuccessToast === 'function') {
          window.showSuccessToast('Playlist eliminada');
        }
      } catch (_) {}
    },

    closePlaylistTracksModal() {
      const modal = document.getElementById('spotifyPlaylistSheetModal');
      if (modal) modal.classList.remove('open');
    },

    playSongFromOpenedSheet(dispIdx) {
      const list = Array.isArray(this._displayedSheetTracks) ? this._displayedSheetTracks : this._openedSheetTracks;
      if (!Array.isArray(list) || !list[dispIdx]) return;
      if (dualStreamEngine.currentTrack &&
          areSameCanonicalSong(dualStreamEngine.currentTrack, list[dispIdx]) &&
          dualStreamEngine.activeSourceType !== 'none' &&
          (dualStreamEngine.fullAudio.src || dualStreamEngine.previewAudio.src)) {
        dualStreamEngine.togglePlayPause();
      } else {
        dualStreamEngine.loadQueueAndPlay(list, dispIdx, this._openedSheetTitle);
      }
      this.renderOpenedSheetTracksList();
    },

    playPianoFromOpenedSheet(dispIdx, explicitDifficulty = null) {
      const list = Array.isArray(this._displayedSheetTracks) ? this._displayedSheetTracks : this._openedSheetTracks;
      if (!Array.isArray(list) || !list[dispIdx]) return;
      if (explicitDifficulty) {
        window._selectedModalDifficulty = explicitDifficulty;
      }
      this.closePlaylistTracksModal();
      this.launchPianoGameForTrack(list[dispIdx], explicitDifficulty);
    },

    playAllFromOpenedSheet(shuffle = false) {
      const baseList = Array.isArray(this._displayedSheetTracks) && this._displayedSheetTracks.length > 0
        ? [...this._displayedSheetTracks]
        : [...(this._openedSheetTracks || [])];
      if (baseList.length === 0) return;
      if (shuffle) {
        for (let i = baseList.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = baseList[i];
          baseList[i] = baseList[j];
          baseList[j] = tmp;
        }
      }
      dualStreamEngine.loadQueueAndPlay(baseList, 0, this._openedSheetTitle);
      this.renderOpenedSheetTracksList();
    },

    launchSwipeDiscoveryForOpenedSheet() {
      const plId = (this._openedSheetPlaylistId && this._openedSheetPlaylistId !== '__favorites__')
        ? this._openedSheetPlaylistId
        : null;
      this.closePlaylistTracksModal();
      if (plId) {
        this.startPlaylistDiscoverySwipeMode(plId);
      } else {
        this.openSwipeTargetPlaylistModal();
      }
    },

    async playLikedSongsPlaylist() {
      await this.openLikedSongsSheetModal();
    },

    async playSavedUserPlaylist(playlistId) {
      await this.openUserPlaylistSheetModal(playlistId);
    },

    // =========================================================================
    // MODO TIKTOK/TINDER PARA PLAYLIST X ("BUSCAR CANCIONES PARA LA PLAYLIST X")
    // =========================================================================
    async openSwipeTargetPlaylistModal() {
      const modal = document.getElementById('cratePlaylistSelectorModal');
      const listCont = document.getElementById('cratePlaylistSelectorList');
      if (!modal || !listCont) return;

      let playlists = [];
      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getAllPlaylists === 'function') {
        playlists = await window.IndexedDBStorage.getAllPlaylists().catch(() => []) || [];
      }

      const generalOptionHtml = this.targetPlaylistObj ? `
        <div onclick="window.DiscoverHomeApp.clearSwipeTargetPlaylist(); window.DiscoverHomeApp.closeSwipeTargetPlaylistModal();" class="spotify-sheet-track-item border border-amber-400/40 bg-amber-500/10 mb-2">
          <div class="w-10 h-10 rounded-lg bg-amber-400/20 flex items-center justify-center text-[#f3d791] flex-shrink-0">
            ${SVG_ICONS.sparkles}
          </div>
          <div class="spotify-track-meta">
            <p class="spotify-track-title">Volver a Para ti (General)</p>
            <p class="spotify-track-artist">Guardar canciones en Tus Me Gusta al deslizar</p>
          </div>
        </div>
      ` : '';

      if (playlists.length === 0) {
        listCont.innerHTML = generalOptionHtml + `
          <div class="p-4 text-center text-xs text-gray-400">
            No tienes playlists creadas todavía. Crea una abajo para empezar a descubrir canciones deslizando a la derecha.
          </div>
        `;
      } else {
        listCont.innerHTML = generalOptionHtml + playlists.map(pl => {
          const isSelected = this.targetPlaylistObj && String(this.targetPlaylistObj.id) === String(pl.id);
          const firstTrack = Array.isArray(pl.tracks) && pl.tracks[0] ? pl.tracks[0] : null;
          const cover = firstTrack ? getBestTrackCover(firstTrack) : './app_logo.png';
          const safeId = String(pl.id).replace(/'/g, "\\'");
          return `
            <div onclick="window.DiscoverHomeApp.startPlaylistDiscoverySwipeMode('${safeId}')" class="spotify-sheet-track-item ${isSelected ? 'playing-now' : ''}">
              <img src="${cover}" onerror="this.onerror=null; this.src='./app_logo.png';" class="spotify-track-cover" alt="">
              <div class="spotify-track-meta">
                <p class="spotify-track-title">${escapeHtmlSafe(pl.title || 'Playlist')}</p>
                <p class="spotify-track-artist">${(pl.tracks || []).length} canciones · Recomendación inteligente</p>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/50 text-[#f3e5ab] text-[10px] font-extrabold">
                ${isSelected ? 'Activa' : 'Elegir'}
              </span>
            </div>
          `;
        }).join('');
      }

      modal.classList.add('open');
    },

    closeSwipeTargetPlaylistModal() {
      const modal = document.getElementById('cratePlaylistSelectorModal');
      if (modal) modal.classList.remove('open');
    },

    async createQuickPlaylistForSwipeMode() {
      const name = prompt('Nombre de la nueva playlist para buscarle canciones en modo Swipe:');
      if (!name || !name.trim()) return;
      if (typeof window.IndexedDBStorage === 'undefined' || typeof window.IndexedDBStorage.putPlaylist !== 'function') return;
      const newPl = {
        id: 'pl_' + Date.now(),
        title: name.trim(),
        createdAt: Date.now(),
        tracks: []
      };
      await window.IndexedDBStorage.putPlaylist(newPl);
      this.closeSwipeTargetPlaylistModal();
      await this.startPlaylistDiscoverySwipeMode(newPl.id);
      this.refreshCarousels();
    },

    async startPlaylistDiscoverySwipeMode(playlistId) {
      if (!playlistId) return;
      this.closeSwipeTargetPlaylistModal();
      this.closePlaylistTracksModal();

      if (typeof window.switchMainTab === 'function') {
        window.switchMainTab('discover');
      }

      let pl = null;
      if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.getPlaylist === 'function') {
        pl = await window.IndexedDBStorage.getPlaylist(playlistId).catch(() => null);
      }
      if (!pl) return;

      this.targetPlaylistId = pl.id;
      this.targetPlaylistObj = pl;
      this._syncTargetPlaylistHeaderUI();

      this.rebuildCrateDeck(true);

      const shell = document.getElementById('crateDiggerSection');
      if (shell && typeof shell.scrollIntoView === 'function') {
        shell.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(`Añadiendo a "${pl.title}": desliza a la derecha para guardar`);
      }
    },

    clearSwipeTargetPlaylist() {
      this.targetPlaylistId = null;
      this.targetPlaylistObj = null;
      this._syncTargetPlaylistHeaderUI();
      this.rebuildCrateDeck(false);
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast('Modo Para ti general activado');
      }
    },

    _syncTargetPlaylistHeaderUI() {
      const btn = document.getElementById('cratePlaylistTargetBtn');
      const label = document.getElementById('cratePlaylistTargetLabel');
      const hasTarget = Boolean(this.targetPlaylistObj);

      if (btn) btn.classList.toggle('active-target', hasTarget);
      if (label) {
        label.textContent = hasTarget
          ? `Añadiendo a: ${this.targetPlaylistObj.title}`
          : 'Buscar para playlist';
      }
    },

    async playYouTubeCollectionContinuous(playlistId, title = 'Colección') {
      try {
        if (typeof window.importCuratedPlaylist === 'function') {
          await window.importCuratedPlaylist(playlistId, title, false);
          return;
        }
        if (typeof window.parseYouTubePlaylistClient === 'function') {
          const parsed = await window.parseYouTubePlaylistClient(playlistId);
          if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
            const tracks = parsed.tracks.map(t => {
              const meta = resolveCuratedTrackMeta(t.id, t.title, t.artist);
              return {
                id: meta.id,
                videoId: meta.videoId,
                _isPlaceholderVid: meta.isPlaceholder,
                title: t.title,
                artist: t.artist || 'Artista',
                thumbnail: meta.isPlaceholder ? (t.thumbnail && !/ytimg\.com/.test(t.thumbnail) ? t.thumbnail : './app_logo.png') : (t.thumbnail || meta.thumbnail),
                source: meta.isPlaceholder ? 'magic_candidate' : 'magic_youtube',
                _isMagicKey: true
              };
            });
            const previewPl = {
              id: `yt_${parsed.id || playlistId}`,
              title: parsed.title || title,
              item_count: tracks.length,
              tracks,
              source: 'youtube',
              createdAt: Date.now(),
              _isUnsavedPreview: true
            };
            if (typeof window.openPlaylistDetailView === 'function') {
              await window.openPlaylistDetailView(previewPl.id, previewPl);
              return;
            }
          }
        }
      } catch (_) {
        if (typeof window.showErrorToast === 'function') {
          window.showErrorToast('No se pudo cargar la colección.');
        }
      }
    },

    // =========================================================================
    // REPRODUCTOR COMPLETO + VIDEOCLIP + KARAOKE EN TIEMPO REAL
    // =========================================================================
    toggleKaraokeTranslation() {
      return karaokeService.toggleTranslation();
    },

    resumeKaraokeAutoScroll() {
      if (karaokeService && typeof karaokeService.resumeAutoScroll === 'function') {
        karaokeService.resumeAutoScroll();
      }
    },

    _updateKaraokeAmbientBackdrop(track = null) {
      const bgEl = document.getElementById('npKaraokeAmbientBg');
      if (!bgEl) return;
      const tr = track || dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (!tr) return;
      const coverUrl = (typeof getBestTrackCover === 'function') ? getBestTrackCover(tr) : (tr.thumbnail || './app_logo.png');
      if (coverUrl) {
        bgEl.style.backgroundImage = `url("${String(coverUrl).replace(/"/g, '\\"')}")`;
      }
    },

    openNowPlayingModal(defaultTab = null) {
      const modal = document.getElementById('nowPlayingTurntableModal');
      if (!modal) return;
      const wasOpen = modal.classList.contains('open');
      modal.classList.add('open');
      if (!wasOpen) {
        modal.scrollTop = 0;
      }
      let karaokeVisible = false;
      if (defaultTab) {
        this.switchNowPlayingTab(defaultTab);
        karaokeVisible = (defaultTab === 'karaoke');
      } else {
        const karaokeStage = document.getElementById('npKaraokeStageContainer');
        karaokeVisible = Boolean(karaokeStage && !karaokeStage.classList.contains('hidden'));
        modal.classList.toggle('karaoke-expanded', karaokeVisible);
      }
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (tr) {
        this._updateKaraokeAmbientBackdrop(tr);
        karaokeService.loadAndRenderTrackLyrics(tr, dualStreamEngine.getRealDurationSec(tr)).catch(() => {});
        this.refreshNowPlayingDiscovery(tr);
      }
      if (karaokeVisible && typeof karaokeService.startRealtimeLoop === 'function') {
        karaokeService.startRealtimeLoop();
      }
      dualStreamEngine._renderQueueListInModal();
      dualStreamEngine._syncRepeatButtonUI();
      if (window.SpotifySuite && typeof window.SpotifySuite.syncNowPlayingBadges === 'function') {
        window.SpotifySuite.syncNowPlayingBadges();
      }
    },

    scrollToNowPlayingExplore() {
      const modal = document.getElementById('nowPlayingTurntableModal');
      const drawer = document.getElementById('npExploreDrawerWrap');
      if (!modal || !drawer) return;
      const top = Math.max(0, drawer.offsetTop - 16);
      modal.scrollTo({ top, behavior: 'smooth' });
    },

    refreshNowPlayingDiscoveryIfOpen(track) {
      const modal = document.getElementById('nowPlayingTurntableModal');
      if (!modal || !modal.classList.contains('open')) return;
      if (track) this.refreshNowPlayingDiscovery(track);
    },

    _extractExploreBaseTitle(rawTitle) {
      return String(rawTitle || '')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\s+-\s+(?:live|en\s+vivo|ac[uú]stic[oa]|acoustic|unplugged|remix|remaster(?:ed)?|version|versi[oó]n|radio\s+edit|instrumental|piano|cover|karaoke|demo|edit|mix|extended|deluxe|single|mono|stereo).*$/i, '')
        .replace(/\s+(?:ft\.?|feat\.?|featuring)\s+.*$/i, '')
        .replace(/\b(?:official\s+music\s+video|official\s+video|official\s+audio|music\s+video|lyric\s+video|audio\s+oficial|video\s+oficial|hd|4k)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    },

    _extractExplorePrimaryArtist(rawArtist) {
      const clean = String(rawArtist || '').trim();
      if (!clean || /^youtube$/i.test(clean) || /^desconocido$/i.test(clean) || /^varios$/i.test(clean)) return '';
      return clean
        .replace(/\s*-\s*topic$/i, '')
        .replace(/\s*(?:vevo|official|oficial)$/i, '')
        .split(/\s+(?:feat\.?|ft\.?|featuring|con|with|vs\.?|x)\s+|\s*[,&/·]\s*/i)[0]
        .trim();
    },

    _detectExploreVersionBadge(title, artist, primaryArtistNorm) {
      const t = String(title || '');
      if (/\b(live|en\s+vivo|directo|concert|concierto|tour|stadium|mtv\s+unplugged)\b/i.test(t)) return 'En vivo';
      if (/\b(ac[uú]stic[oa]|acoustic|unplugged|stripped)\b/i.test(t)) return 'Acústico';
      if (/\b(remix|mix|club|dub|sped\s+up|slowed|reverb|mashup|dj|bootleg|extended)\b/i.test(t)) return 'Remix';
      if (/\b(piano|lullaby|solo\s+piano)\b/i.test(t)) return 'Piano';
      if (/\b(instrumental|karaoke|backing|orchestral|sinf[oó]nic|strings|violin|guitar)\b/i.test(t)) return 'Instrumental';
      if (/\b(remaster|remastered|anniversary|deluxe|edition)\b/i.test(t)) return 'Remaster';
      if (/\b(radio\s+edit|single\s+version|demo|alternate|studio)\b/i.test(t)) return 'Edición';
      const itemArtNorm = normalizeSongPart(this._extractExplorePrimaryArtist(artist), true);
      if (primaryArtistNorm && itemArtNorm && itemArtNorm !== primaryArtistNorm) return 'Cover';
      return 'Versión';
    },

    _normalizeItunesExploreTrack(item, idPrefix, idx) {
      if (!item || !item.trackName) return null;
      const artUrl = item.artworkUrl100 ? String(item.artworkUrl100).replace('100x100bb', '600x600bb') : '';
      return {
        id: `${idPrefix}_${item.trackId || Date.now()}_${idx}`,
        title: String(item.trackName || '').trim(),
        artist: String(item.artistName || 'Artista').trim(),
        genre: String(item.primaryGenreName || '').trim(),
        releaseYear: item.releaseDate ? parseInt(String(item.releaseDate).slice(0, 4), 10) : null,
        durationSec: item.trackTimeMillis ? Math.max(30, Math.round(item.trackTimeMillis / 1000)) : 185,
        previewUrl: '',
        artworkUrl600: artUrl,
        thumbnail: artUrl || './app_logo.png',
        source: 'magic_youtube',
        _isMagicKey: true
      };
    },

    async _fetchItunesSongsClientOnly(term, limit = 20, timeoutMs = 2600) {
      const q = String(term || '').trim();
      if (!q) return [];
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${limit}&country=ES`,
          { signal: ctrl.signal }
        );
        clearTimeout(tid);
        if (!resp.ok) return [];
        const data = await resp.json();
        return Array.isArray(data?.results) ? data.results : [];
      } catch (_) {
        clearTimeout(tid);
        return [];
      }
    },

    _escExploreHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    _renderNowPlayingExploreUI(state) {
      const versionsEl = document.getElementById('npExploreVersionsList');
      const versionsCountEl = document.getElementById('npExploreVersionsCount');
      const artistNameEl = document.getElementById('npExploreArtistName');
      const artistListEl = document.getElementById('npExploreArtistList');
      const similarListEl = document.getElementById('npExploreSimilarList');
      if (!versionsEl || !artistListEl || !similarListEl) return;

      const pianoIconSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><line x1="8" y1="4" x2="8" y2="14"/><line x1="12" y1="4" x2="12" y2="14"/><line x1="16" y1="4" x2="16" y2="14"/><line x1="6" y1="14" x2="6" y2="20"/><line x1="10" y1="14" x2="10" y2="20"/><line x1="14" y1="14" x2="14" y2="20"/><line x1="18" y1="14" x2="18" y2="20"/></svg>`;

      if (artistNameEl) {
        artistNameEl.textContent = state.primaryArtist || 'este artista';
      }

      // 1. Otras versiones — Fundas de vinilo con disco asomando
      const versions = Array.isArray(state.versions) ? state.versions : [];
      if (versionsCountEl) {
        versionsCountEl.textContent = versions.length > 0 ? `${versions.length} ED.` : '';
        versionsCountEl.classList.toggle('hidden', versions.length === 0);
      }
      if (state.loading && versions.length === 0) {
        versionsEl.innerHTML = `<div class="np-explore-skeleton sleeve"></div><div class="np-explore-skeleton sleeve"></div><div class="np-explore-skeleton sleeve"></div>`;
      } else if (versions.length === 0) {
        versionsEl.innerHTML = `<div class="np-explore-empty">No se encontraron otras versiones o covers para esta canción.</div>`;
      } else {
        versionsEl.innerHTML = versions.map((item, idx) => {
          const cover = getBestTrackCover(item.track) || './app_logo.png';
          const badge = this._escExploreHtml(item.badge || 'Versión');
          const title = this._escExploreHtml(item.track.title || 'Canción');
          const artist = this._escExploreHtml(item.track.artist || 'Artista');
          const imgId = `npExpImg_versions_${idx}`;
          return `
            <div class="np-sleeve-card" onclick="window.DiscoverHomeApp && window.DiscoverHomeApp.playNowPlayingExploreItem('versions', ${idx})">
              <div class="np-sleeve-visual">
                <div class="np-sleeve-disc" aria-hidden="true"></div>
                <div class="np-sleeve-cover-box">
                  <img id="${imgId}" src="${this._escExploreHtml(cover)}" onerror="this.onerror=null;this.src='./app_logo.png';" class="np-sleeve-cover-img" alt="" loading="lazy" decoding="async">
                  <div class="np-sleeve-scrim">
                    <span class="np-sleeve-tag">${badge}</span>
                    <button type="button" class="np-sleeve-piano-btn" title="Jugar al piano" onclick="event.stopPropagation(); window.DiscoverHomeApp && window.DiscoverHomeApp.playPianoNowPlayingExploreItem('versions', ${idx})">${pianoIconSvg}</button>
                  </div>
                </div>
              </div>
              <div class="np-sleeve-info">
                <span class="np-sleeve-title">${title}</span>
                <span class="np-sleeve-artist">${artist}</span>
              </div>
            </div>
          `;
        }).join('');
      }

      // 2. Mas del artista — Tracklist numerado estilo contraportada de LP
      const artistTracks = Array.isArray(state.artistTracks) ? state.artistTracks : [];
      if (state.loading && artistTracks.length === 0) {
        artistListEl.innerHTML = `<div class="np-explore-skeleton"></div><div class="np-explore-skeleton"></div><div class="np-explore-skeleton"></div>`;
      } else if (artistTracks.length === 0) {
        artistListEl.innerHTML = `<div class="np-explore-empty">No se encontraron más canciones de este artista.</div>`;
      } else {
        artistListEl.innerHTML = artistTracks.map((tr, idx) => {
          const cover = getBestTrackCover(tr) || './app_logo.png';
          const title = this._escExploreHtml(tr.title || 'Canción');
          const numStr = String(idx + 1).padStart(2, '0');
          const metaParts = [];
          if (tr.releaseYear) metaParts.push(String(tr.releaseYear));
          if (tr.genre) metaParts.push(tr.genre);
          if (!metaParts.length) metaParts.push(tr.artist || 'Artista');
          const sub = this._escExploreHtml(metaParts.join(' · '));
          const imgId = `npExpImg_artistTracks_${idx}`;
          return `
            <div class="np-lp-row" onclick="window.DiscoverHomeApp && window.DiscoverHomeApp.playNowPlayingExploreItem('artistTracks', ${idx})">
              <span class="np-lp-num">${numStr}</span>
              <img id="${imgId}" src="${this._escExploreHtml(cover)}" onerror="this.onerror=null;this.src='./app_logo.png';" class="np-lp-art" alt="" loading="lazy" decoding="async">
              <div class="np-lp-meta">
                <span class="np-lp-title">${title}</span>
                <span class="np-lp-sub">${sub}</span>
              </div>
              <button type="button" class="np-lp-piano-btn" title="Jugar al piano" onclick="event.stopPropagation(); window.DiscoverHomeApp && window.DiscoverHomeApp.playPianoNowPlayingExploreItem('artistTracks', ${idx})">${pianoIconSvg}</button>
            </div>
          `;
        }).join('');
      }

      // 3. Sugerencias parecidas — Mosaico editorial 2 columnas a sangre
      const similarTracks = Array.isArray(state.similarTracks) ? state.similarTracks : [];
      if (state.loading && similarTracks.length === 0) {
        similarListEl.innerHTML = `<div class="np-explore-skeleton mosaic"></div><div class="np-explore-skeleton mosaic"></div><div class="np-explore-skeleton mosaic"></div><div class="np-explore-skeleton mosaic"></div>`;
      } else if (similarTracks.length === 0) {
        similarListEl.innerHTML = `<div class="np-explore-empty">No se encontraron sugerencias parecidas todavía.</div>`;
      } else {
        similarListEl.innerHTML = similarTracks.map((tr, idx) => {
          const cover = getBestTrackCover(tr) || './app_logo.png';
          const title = this._escExploreHtml(tr.title || 'Canción');
          const artist = this._escExploreHtml(tr.artist || 'Artista');
          const imgId = `npExpImg_similarTracks_${idx}`;
          return `
            <div class="np-mosaic-tile" onclick="window.DiscoverHomeApp && window.DiscoverHomeApp.playNowPlayingExploreItem('similarTracks', ${idx})">
              <img id="${imgId}" src="${this._escExploreHtml(cover)}" onerror="this.onerror=null;this.src='./app_logo.png';" class="np-mosaic-img" alt="" loading="lazy" decoding="async">
              <button type="button" class="np-mosaic-piano-btn" title="Jugar al piano" onclick="event.stopPropagation(); window.DiscoverHomeApp && window.DiscoverHomeApp.playPianoNowPlayingExploreItem('similarTracks', ${idx})">${pianoIconSvg}</button>
              <div class="np-mosaic-overlay">
                <span class="np-mosaic-title">${title}</span>
                <span class="np-mosaic-artist">${artist}</span>
              </div>
            </div>
          `;
        }).join('');
      }
    },

    async _hydrateMissingExploreCovers(state, reqToken) {
      if (!state) return;
      if (!this._npExploreCoverCache) this._npExploreCoverCache = new Map();

      const tasks = [];
      const enqueue = (sectionKey, idx, tr) => {
        if (!tr || !tr.title) return;
        if (hasRealHttpCover(tr)) return;
        const sig = this._getTrackCanonSig(tr) || `${tr.title}|${tr.artist}`;
        if (this._npExploreCoverCache.has(sig)) {
          const cachedUrl = this._npExploreCoverCache.get(sig);
          if (cachedUrl) {
            tr.artworkUrl600 = cachedUrl;
            tr.thumbnail = cachedUrl;
            const el = document.getElementById(`npExpImg_${sectionKey}_${idx}`);
            if (el) el.src = cachedUrl;
          }
          return;
        }
        tasks.push({ sectionKey, idx, tr, sig });
      };

      (state.versions || []).forEach((v, i) => enqueue('versions', i, v && v.track));
      (state.artistTracks || []).forEach((tr, i) => enqueue('artistTracks', i, tr));
      (state.similarTracks || []).forEach((tr, i) => enqueue('similarTracks', i, tr));

      if (!tasks.length) return;

      let cursor = 0;
      const runWorker = async () => {
        while (cursor < tasks.length && reqToken === this._npExploreReqToken) {
          const item = tasks[cursor++];
          const cleanT = this._extractExploreBaseTitle(item.tr.title) || item.tr.title;
          const cleanA = this._extractExplorePrimaryArtist(item.tr.artist);
          const q = cleanA ? `${cleanA} ${cleanT}` : cleanT;
          let rows = await this._fetchItunesSongsClientOnly(q, 5, 2400);
          if (!rows.length && cleanT && cleanA) {
            rows = await this._fetchItunesSongsClientOnly(cleanT, 4, 2000);
          }
          if (reqToken !== this._npExploreReqToken) return;
          const wantA = normalizeSongPart(cleanA, true);
          const best = rows.find(r => r && r.artworkUrl100 && (!wantA || normalizeSongPart(r.artistName || '', true).includes(wantA)))
            || rows.find(r => r && r.artworkUrl100);
          if (best && best.artworkUrl100) {
            const hiUrl = String(best.artworkUrl100).replace('100x100bb', '600x600bb');
            this._npExploreCoverCache.set(item.sig, hiUrl);
            item.tr.artworkUrl600 = hiUrl;
            item.tr.thumbnail = hiUrl;
            if (!item.tr.releaseYear && best.releaseDate) {
              item.tr.releaseYear = parseInt(String(best.releaseDate).slice(0, 4), 10) || item.tr.releaseYear;
            }
            if (!item.tr.genre && best.primaryGenreName) {
              item.tr.genre = String(best.primaryGenreName);
            }
            const imgEl = document.getElementById(`npExpImg_${item.sectionKey}_${item.idx}`);
            if (imgEl && imgEl.isConnected) {
              imgEl.src = hiUrl;
            }
          }
        }
      };

      const concurrency = Math.min(4, tasks.length);
      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
    },

    async refreshNowPlayingDiscovery(track) {
      if (!track || !track.title) return;
      if (!this._npExploreCache) this._npExploreCache = new Map();
      if (!this._npExploreArtistCache) this._npExploreArtistCache = new Map();
      this._npExploreReqToken = (this._npExploreReqToken || 0) + 1;
      const reqToken = this._npExploreReqToken;

      const curSig = this._getTrackCanonSig(track);
      const baseTitle = this._extractExploreBaseTitle(track.title) || String(track.title || '').trim();
      const baseTitleNorm = normalizeSongPart(baseTitle, false);
      const fullTitleNorm = normalizeSongPart(track.title, false);
      const primaryArtist = this._extractExplorePrimaryArtist(track.artist);
      const primaryArtistNorm = normalizeSongPart(primaryArtist, true);

      const cacheKey = `${curSig}|${baseTitleNorm}|${primaryArtistNorm}`;
      if (this._npExploreCache.has(cacheKey)) {
        const cached = this._npExploreCache.get(cacheKey);
        this._npExploreState = cached;
        this._renderNowPlayingExploreUI(cached);
        this._hydrateMissingExploreCovers(cached, reqToken).catch(() => {});
        return;
      }

      const pool = this.getAllCandidatePool();
      const curIdStr = String(track.id || '');

      const upgradeTrackArtIfBetter = (existing, incoming) => {
        if (!existing || !incoming) return;
        if (!hasRealHttpCover(existing) && hasRealHttpCover(incoming)) {
          existing.artworkUrl600 = incoming.artworkUrl600 || incoming.thumbnail;
          existing.thumbnail = existing.artworkUrl600;
        }
        if (!existing.releaseYear && incoming.releaseYear) existing.releaseYear = incoming.releaseYear;
        if (!existing.genre && incoming.genre) existing.genre = incoming.genre;
      };

      // --- Fase 1 instantanea (0 ms, local en memoria) ---
      const versions = [];
      const versionMap = new Map();
      const addVersion = (tr) => {
        if (!tr || !tr.title) return;
        const trId = String(tr.id || '');
        const trTitleNorm = normalizeSongPart(tr.title, false);
        const trArtNorm = normalizeSongPart(this._extractExplorePrimaryArtist(tr.artist), true);
        if (trId && curIdStr && trId === curIdStr) return;
        // Excluir duplicado exacto de la misma grabacion
        if (trTitleNorm === fullTitleNorm && trArtNorm === primaryArtistNorm) return;
        const vKey = `${trTitleNorm}|${trArtNorm}`;
        if (versionMap.has(vKey)) {
          upgradeTrackArtIfBetter(versionMap.get(vKey).track, tr);
          return;
        }
        const candBase = normalizeSongPart(this._extractExploreBaseTitle(tr.title), false);
        if (!baseTitleNorm || !candBase) return;
        const matchesBase = (candBase === baseTitleNorm) ||
          (baseTitleNorm.length >= 5 && (candBase.includes(baseTitleNorm) || baseTitleNorm.includes(candBase)));
        if (!matchesBase) return;
        const badge = this._detectExploreVersionBadge(tr.title, tr.artist, primaryArtistNorm);
        const entry = { track: tr, badge };
        versionMap.set(vKey, entry);
        versions.push(entry);
      };

      const artistTracks = [];
      const artistMap = new Map();
      const addArtistTrack = (tr) => {
        if (!tr || !tr.title) return;
        const trId = String(tr.id || '');
        if (trId && curIdStr && trId === curIdStr) return;
        const trArtNorm = normalizeSongPart(this._extractExplorePrimaryArtist(tr.artist), true);
        const trFullArtNorm = normalizeSongPart(tr.artist || '', true);
        if (!primaryArtistNorm) return;
        const isSameArtist = trArtNorm === primaryArtistNorm ||
          (primaryArtistNorm.length >= 4 && trFullArtNorm.includes(primaryArtistNorm));
        if (!isSameArtist) return;
        const trBase = normalizeSongPart(this._extractExploreBaseTitle(tr.title), false);
        if (trBase && trBase === baseTitleNorm) return;
        const key = trBase || normalizeSongPart(tr.title, false);
        if (!key) return;
        if (artistMap.has(key)) {
          upgradeTrackArtIfBetter(artistMap.get(key), tr);
          return;
        }
        artistMap.set(key, tr);
        artistTracks.push(tr);
      };

      for (const p of pool) {
        addVersion(p);
        addArtistTrack(p);
      }

      // Similares instantaneas desde catalogo local usando ADN musical (coseno + genero + epoca)
      const seedVec = dnaEngine.encodeTrackVector(track);
      const seedGenre = String(track.genre || '').toLowerCase();
      const seedYear = Number(track.releaseYear) || 0;
      const similarMap = new Map();
      const similarArtistCounts = new Map();
      const similarTracks = [];
      const addSimilarTrack = (tr) => {
        if (!tr || !tr.title) return false;
        const trId = String(tr.id || '');
        if (trId && curIdStr && trId === curIdStr) return false;
        const trSig = this._getTrackCanonSig(tr);
        if (!trSig || trSig === curSig) return false;
        if (similarMap.has(trSig)) {
          upgradeTrackArtIfBetter(similarMap.get(trSig), tr);
          return false;
        }
        const trBase = normalizeSongPart(this._extractExploreBaseTitle(tr.title), false);
        if (trBase && trBase === baseTitleNorm) return false;
        const trArtNorm = normalizeSongPart(this._extractExplorePrimaryArtist(tr.artist), true);
        if (primaryArtistNorm && trArtNorm === primaryArtistNorm) return false;
        const cnt = similarArtistCounts.get(trArtNorm) || 0;
        if (trArtNorm && cnt >= 1) return false;
        similarMap.set(trSig, tr);
        if (trArtNorm) similarArtistCounts.set(trArtNorm, cnt + 1);
        similarTracks.push(tr);
        return true;
      };

      const scoredLocal = pool
        .filter(t => String(t.id) !== curIdStr)
        .map(t => {
          let sc = dnaEngine.cosineSimilarity(seedVec, dnaEngine.encodeTrackVector(t));
          const g = String(t.genre || '').toLowerCase();
          if (seedGenre && g && (g.includes(seedGenre) || seedGenre.includes(g))) sc += 0.24;
          const y = Number(t.releaseYear) || 0;
          if (seedYear && y && Math.abs(seedYear - y) <= 7) sc += 0.14;
          if (hasRealHttpCover(t)) sc += 0.16;
          return { track: t, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      for (const item of scoredLocal) {
        if (similarTracks.length >= 8) break;
        addSimilarTrack(item.track);
      }

      const initialState = {
        sig: cacheKey,
        primaryArtist,
        loading: true,
        versions: versions.slice(0, 12),
        artistTracks: artistTracks.slice(0, 8),
        similarTracks: similarTracks.slice(0, 8)
      };
      this._npExploreState = initialState;
      this._renderNowPlayingExploreUI(initialState);

      // --- Fase 2: Enriquecimiento directo cliente -> iTunes (0 bytes de trafico Render) ---
      let detectedGenre = String(track.genre || '').trim();
      try {
        const versionPromise = baseTitle
          ? this._fetchItunesSongsClientOnly(baseTitle, 24, 2800)
          : Promise.resolve([]);

        let artistPromise;
        if (!primaryArtist) {
          artistPromise = Promise.resolve([]);
        } else if (this._npExploreArtistCache.has(primaryArtistNorm)) {
          artistPromise = Promise.resolve(this._npExploreArtistCache.get(primaryArtistNorm));
        } else {
          artistPromise = this._fetchItunesSongsClientOnly(primaryArtist, 25, 2800).then((rows) => {
            if (rows.length > 0) {
              if (this._npExploreArtistCache.size > 40) {
                const firstK = this._npExploreArtistCache.keys().next().value;
                this._npExploreArtistCache.delete(firstK);
              }
              this._npExploreArtistCache.set(primaryArtistNorm, rows);
            }
            return rows;
          });
        }

        const [verRows, artRows] = await Promise.all([versionPromise, artistPromise]);
        if (reqToken !== this._npExploreReqToken) return;

        verRows.forEach((it, idx) => {
          if (!detectedGenre && it && it.primaryGenreName) detectedGenre = String(it.primaryGenreName);
          const norm = this._normalizeItunesExploreTrack(it, 'np_ver', idx);
          if (norm) addVersion(norm);
        });

        artRows.forEach((it, idx) => {
          if (!detectedGenre && it && it.primaryGenreName) detectedGenre = String(it.primaryGenreName);
          const norm = this._normalizeItunesExploreTrack(it, 'np_art', idx);
          if (norm) {
            addVersion(norm);
            addArtistTrack(norm);
          }
        });

        // Si aun tenemos pocas versiones (< 4), buscar variantes especificas (live/acoustic/remix/piano) en iTunes
        if (versions.length < 4 && baseTitle) {
          const altQuery = primaryArtist ? `${baseTitle} ${primaryArtist} live acoustic remix` : `${baseTitle} acoustic live piano`;
          const extraVer = await this._fetchItunesSongsClientOnly(altQuery, 14, 2400);
          if (reqToken !== this._npExploreReqToken) return;
          extraVer.forEach((it, idx) => {
            const norm = this._normalizeItunesExploreTrack(it, 'np_ver2', idx);
            if (norm) addVersion(norm);
          });
        }

        // Si las sugerencias parecidas son pocas (< 8) y conocemos el genero, enriquecer desde iTunes (0 Render)
        if (similarTracks.length < 8 && detectedGenre) {
          const simQuery = seedYear ? `${detectedGenre} ${Math.floor(seedYear / 10) * 10}s hits` : `${detectedGenre} hits`;
          const simRows = await this._fetchItunesSongsClientOnly(simQuery, 18, 2400);
          if (reqToken !== this._npExploreReqToken) return;
          simRows.forEach((it, idx) => {
            if (similarTracks.length >= 8) return;
            const norm = this._normalizeItunesExploreTrack(it, 'np_sim', idx);
            if (norm) addSimilarTrack(norm);
          });
        }
      } catch (_) {}

      if (reqToken !== this._npExploreReqToken) return;

      // Priorizar variantes oficiales con portada real
      versions.sort((a, b) => {
        const aOwn = primaryArtistNorm && normalizeSongPart(this._extractExplorePrimaryArtist(a.track.artist), true) === primaryArtistNorm ? 1 : 0;
        const bOwn = primaryArtistNorm && normalizeSongPart(this._extractExplorePrimaryArtist(b.track.artist), true) === primaryArtistNorm ? 1 : 0;
        if (aOwn !== bOwn) return bOwn - aOwn;
        const aCov = hasRealHttpCover(a.track) ? 1 : 0;
        const bCov = hasRealHttpCover(b.track) ? 1 : 0;
        return bCov - aCov;
      });

      artistTracks.sort((a, b) => (hasRealHttpCover(b) ? 1 : 0) - (hasRealHttpCover(a) ? 1 : 0));

      const finalState = {
        sig: cacheKey,
        primaryArtist,
        loading: false,
        versions: versions.slice(0, 12),
        artistTracks: artistTracks.slice(0, 8),
        similarTracks: similarTracks.slice(0, 8)
      };

      if (this._npExploreCache.size >= 30) {
        const oldestKey = this._npExploreCache.keys().next().value;
        this._npExploreCache.delete(oldestKey);
      }
      this._npExploreCache.set(cacheKey, finalState);
      this._npExploreState = finalState;
      this._renderNowPlayingExploreUI(finalState);

      // Hidratar en paralelo cualquier portada que falte (Grita, Agua, temas locales) directo desde iTunes (0 Render)
      this._hydrateMissingExploreCovers(finalState, reqToken).catch(() => {});
    },

    _getNowPlayingExploreTrack(sectionKey, idx) {
      const st = this._npExploreState;
      if (!st) return null;
      if (sectionKey === 'versions') {
        return st.versions && st.versions[idx] ? st.versions[idx].track : null;
      }
      const list = st[sectionKey];
      return Array.isArray(list) && list[idx] ? list[idx] : null;
    },

    playNowPlayingExploreItem(sectionKey, idx) {
      const track = this._getNowPlayingExploreTrack(sectionKey, idx);
      if (!track) return;
      const st = this._npExploreState || {};
      let queueList = [];
      let label = 'Descubrir';
      if (sectionKey === 'versions') {
        queueList = (st.versions || []).map(v => v.track);
        label = `Versiones · ${track.title}`;
      } else if (sectionKey === 'artistTracks') {
        queueList = st.artistTracks || [];
        label = st.primaryArtist ? `Más de ${st.primaryArtist}` : 'Artista';
      } else {
        queueList = st.similarTracks || [];
        label = `Similares · ${track.title}`;
      }
      const startIndex = Math.max(0, queueList.indexOf(track));
      dualStreamEngine.loadQueueAndPlay(queueList.length ? queueList : [track], startIndex, label);
      const modal = document.getElementById('nowPlayingTurntableModal');
      if (modal) modal.scrollTo({ top: 0, behavior: 'smooth' });
    },

    playPianoNowPlayingExploreItem(sectionKey, idx) {
      const track = this._getNowPlayingExploreTrack(sectionKey, idx);
      if (!track) return;
      this.closeNowPlayingModal();
      this.launchPianoGameForTrack(track);
    },

    closeNowPlayingModal() {
      if (karaokeService && typeof karaokeService.stopRealtimeLoop === 'function') {
        karaokeService.stopRealtimeLoop();
      }
      const modal = document.getElementById('nowPlayingTurntableModal');
      if (modal) {
        modal.classList.remove('open');
      }
    },

    switchNowPlayingTab(tab = 'vinyl') {
      const isKaraoke = tab === 'karaoke';
      const isVideoclip = tab === 'videoclip';
      const isVinyl = !isKaraoke && !isVideoclip;

      const modal = document.getElementById('nowPlayingTurntableModal');
      if (modal) {
        modal.classList.toggle('karaoke-expanded', isKaraoke);
      }

      const vinylStage = document.getElementById('npTurntablePlatterInteractive') || document.getElementById('npVinylStageContainer');
      const karaokeStage = document.getElementById('npKaraokeStageContainer');
      const videoclipStage = document.getElementById('npVideoclipStageContainer');

      const tabVinylBtn = document.getElementById('npTabVinylBtn');
      const tabVideoclipBtn = document.getElementById('npTabVideoclipBtn');
      const tabKaraokeBtn = document.getElementById('npTabKaraokeBtn');

      if (vinylStage) vinylStage.classList.toggle('hidden', !isVinyl);
      if (karaokeStage) karaokeStage.classList.toggle('hidden', !isKaraoke);
      if (videoclipStage) videoclipStage.classList.toggle('hidden', !isVideoclip);

      if (tabVinylBtn) tabVinylBtn.classList.toggle('active', isVinyl);
      if (tabVideoclipBtn) tabVideoclipBtn.classList.toggle('active', isVideoclip);
      if (tabKaraokeBtn) tabKaraokeBtn.classList.toggle('active', isKaraoke);

      if (isKaraoke) {
        this._updateKaraokeAmbientBackdrop();
        if (typeof karaokeService.startRealtimeLoop === 'function') {
          karaokeService.startRealtimeLoop();
        }
      } else if (typeof karaokeService.stopRealtimeLoop === 'function') {
        karaokeService.stopRealtimeLoop();
      }

      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (isVideoclip && tr) {
        this._mountNowPlayingVideoclipForTrack(tr);
      } else if (isKaraoke && tr) {
        const key = karaokeService._makeKey(tr);
        const scrollEl = document.getElementById('npKaraokeScrollBox');
        const alreadyRendered = (
          karaokeService.currentTrackKey === key &&
          Array.isArray(karaokeService.currentLyrics) &&
          karaokeService.currentLyrics.length > 0 &&
          scrollEl &&
          scrollEl.children.length > 0
        );
        if (alreadyRendered) {
          karaokeService.syncTime(dualStreamEngine.getCurrentSongTimeSec(), { forceScroll: true });
        } else {
          karaokeService.loadAndRenderTrackLyrics(tr, dualStreamEngine.getRealDurationSec(tr)).then(() => {
            karaokeService.syncTime(dualStreamEngine.getCurrentSongTimeSec(), { forceScroll: true });
          }).catch(() => {});
        }
      }
    },

    openKaraokeForCurrent() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (tr && !dualStreamEngine.isPlaying()) {
        dualStreamEngine.playTrack(tr);
      }
      this.openNowPlayingModal('karaoke');
    },

    openKaraokeFromMiniPlayer(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      this.openNowPlayingModal('karaoke');
    },

    async seekToKaraokeLine(lineIdx) {
      if (!karaokeService || !Array.isArray(karaokeService.currentLyrics)) return;
      const line = karaokeService.currentLyrics[lineIdx];
      if (!line || line._isPlainOnly || !Number.isFinite(Number(line.timeSec))) return;

      const targetAudioSec = Math.max(0, +(Number(line.timeSec) - 0.08).toFixed(2));
      if (typeof karaokeService.resumeAutoScroll === 'function') {
        karaokeService.resumeAutoScroll({ skipScroll: true });
      }
      karaokeService.activeLineIndex = -1;

      if (!dualStreamEngine.currentTrack) {
        const active = this.getActiveCrateTrack();
        if (!active) return;
        karaokeService.syncTime(targetAudioSec, { forceScroll: true, immediateLineIdx: lineIdx });
        await dualStreamEngine.playTrack(active, { autoPlay: true, startOffsetSec: targetAudioSec });
        return;
      }

      await dualStreamEngine.seekToSeconds(targetAudioSec, { ensurePlay: true, lineIdx });
    },

    jumpToChorus() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (!tr) return;
      const chorusSec = dualStreamEngine.getChorusOffsetSec(tr);
      dualStreamEngine.seekToSeconds(chorusSec, { ensurePlay: true });
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast('Saltando al estribillo principal');
      }
    },

    toggleSmartShuffle() {
      dualStreamEngine.smartShuffleEnabled = !dualStreamEngine.smartShuffleEnabled;
      const btn = document.getElementById('npSmartShuffleBtn');
      if (btn) {
        btn.classList.toggle('active', dualStreamEngine.smartShuffleEnabled);
      }
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast(dualStreamEngine.smartShuffleEnabled ? 'Modo Aleatorio Inteligente activado' : 'Modo Aleatorio desactivado');
      }
    },

    cycleRepeatMode() {
      const next = dualStreamEngine.cycleRepeatMode();
      if (typeof window.showSuccessToast === 'function') {
        const msg = next === 'one'
          ? 'Repetir esta canción'
          : (next === 'all' ? 'Repetir toda la cola' : 'Repetición desactivada');
        window.showSuccessToast(msg);
      }
    },

    toggleQueueDrawerInModal() {
      const drawer = document.getElementById('npQueueDrawerSection');
      if (!drawer) return;
      drawer.classList.toggle('hidden');
      const dockBtn = document.getElementById('npDockQueueBtn');
      if (dockBtn) dockBtn.classList.toggle('active', !drawer.classList.contains('hidden'));
      dualStreamEngine._renderQueueListInModal();
      if (!drawer.classList.contains('hidden')) {
        setTimeout(() => {
          try { drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
        }, 40);
      }
    },

    playQueueIndex(idx) {
      if (!dualStreamEngine.queue[idx]) return;
      dualStreamEngine.queueIndex = idx;
      dualStreamEngine.playTrack(dualStreamEngine.queue[idx], { syncQueue: false });
      dualStreamEngine._renderQueueListInModal();
    },

    moveQueueItem(idx, delta) {
      dualStreamEngine.moveQueueItem(idx, delta);
    },

    clearUpcomingQueue() {
      dualStreamEngine.clearUpcomingQueue();
      if (typeof window.showSuccessToast === 'function') {
        window.showSuccessToast('Cola siguiente vaciada');
      }
    },

    async saveQueueAsPlaylist() {
      if (!dualStreamEngine.queue || dualStreamEngine.queue.length === 0) return;
      const defaultTitle = `Mi Cola · ${new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}`;
      const title = (typeof window.prompt === 'function' ? window.prompt('Nombre para guardar esta cola como Playlist:', defaultTitle) : defaultTitle);
      if (!title || !String(title).trim()) return;
      try {
        if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.savePlaylist === 'function') {
          const cleanTracks = dualStreamEngine.queue.map(t => this._normalizeTrackForVaultStorage(t));
          const newPl = {
            id: `pl_queue_${Date.now()}`,
            title: String(title).trim(),
            createdAt: Date.now(),
            tracks: cleanTracks
          };
          await window.IndexedDBStorage.savePlaylist(newPl);
          if (typeof window.updateLibraryVaultBadges === 'function') window.updateLibraryVaultBadges();
          if (typeof window.renderPlaylistsSubtab === 'function') window.renderPlaylistsSubtab();
          this.refreshCarousels();
          if (typeof window.showSuccessToast === 'function') {
            window.showSuccessToast(`Playlist "${newPl.title}" guardada (${cleanTracks.length} pistas)`);
          }
        }
      } catch (_) {}
    },

    removeTrackFromQueue(idx) {
      if (idx < 0 || idx >= dualStreamEngine.queue.length) return;
      dualStreamEngine.queue.splice(idx, 1);
      if (dualStreamEngine.queueIndex >= dualStreamEngine.queue.length) {
        dualStreamEngine.queueIndex = Math.max(0, dualStreamEngine.queue.length - 1);
      }
      dualStreamEngine._renderQueueListInModal();
    },

    async toggleLikeCurrentPlayerTrack() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (!tr) return;
      const isAlreadyFav = (typeof window.favoriteIdsSet !== 'undefined' && window.favoriteIdsSet.has(tr.id)) ||
                           dnaEngine.likes.has(String(tr.id));
      if (isAlreadyFav) {
        dnaEngine.likes.delete(String(tr.id));
        dnaEngine.saveToStorage(true);
        if (typeof window.favoriteIdsSet !== 'undefined') window.favoriteIdsSet.delete(tr.id);
        if (typeof window.IndexedDBStorage !== 'undefined' && typeof window.IndexedDBStorage.deleteFavorite === 'function') {
          await window.IndexedDBStorage.deleteFavorite(tr.id).catch(() => {});
        }
      } else {
        await this.saveTrackToFavoritesNormalized(tr, true);
      }
      dualStreamEngine._updatePlayerMetadataUI(tr);
      this.refreshCarousels();
    },

    getAudioEngine() {
      return dualStreamEngine;
    },

    getDnaEngine() {
      return dnaEngine;
    },

    getKaraokeService() {
      return karaokeService;
    },

    getGraphService() {
      return graphService;
    },

    getBestTrackCover(track) {
      return getBestTrackCover(track);
    },

    openAudioStudio() {
      if (window.SpotifySuite && typeof window.SpotifySuite.openAudioStudio === 'function') {
        window.SpotifySuite.openAudioStudio();
      }
    },

    openSleepTimer() {
      if (window.SpotifySuite && typeof window.SpotifySuite.openSleepTimer === 'function') {
        window.SpotifySuite.openSleepTimer();
      }
    },

    openArtistProfile(artistName = '', seedTrack = null) {
      const targetArtist = artistName || (dualStreamEngine.currentTrack && dualStreamEngine.currentTrack.artist) || '';
      const seed = seedTrack || dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (window.SpotifySuite && typeof window.SpotifySuite.openArtistProfile === 'function') {
        window.SpotifySuite.openArtistProfile(targetArtist, seed);
      }
    },

    openListeningStats() {
      if (window.SpotifySuite && typeof window.SpotifySuite.openListeningStats === 'function') {
        window.SpotifySuite.openListeningStats();
      }
    },

    openShareCard(track = null) {
      const tr = track || dualStreamEngine.currentTrack || this.getActiveCrateTrack();
      if (window.SpotifySuite && typeof window.SpotifySuite.openShareCard === 'function') {
        window.SpotifySuite.openShareCard(tr);
      }
    },

    openEarArcade(seedTrack = null) {
      window.isEarArcadeActive = true;
      if (typeof window.pauseMenuAmbientMusic === 'function') {
        window.pauseMenuAmbientMusic();
      }
      if (window.EarArcade && typeof window.EarArcade.open === 'function') {
        window.EarArcade.open(seedTrack);
      }
    },

    openEarArcadeForCurrent() {
      const tr = dualStreamEngine.currentTrack || this.getActiveCrateTrack() || null;
      this.openEarArcade(tr);
    },

    renderCarousels() {
      return this.refreshCarousels();
    },

    toggleLikeCurrentPlaying(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      this.toggleLikeCurrentPlayerTrack();
    },

    togglePlayPauseMini(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (!dualStreamEngine.currentTrack) {
        const top = this.getActiveCrateTrack();
        if (top) {
          dualStreamEngine.playTrack(top, { autoPlay: true, isCratePreview: true, syncQueue: false });
          return;
        }
      }
      if (dualStreamEngine.activeSourceType === 'none' || (!dualStreamEngine.fullAudio.src && !dualStreamEngine.previewAudio.src)) {
        if (dualStreamEngine.currentTrack) {
          dualStreamEngine.playTrack(dualStreamEngine.currentTrack);
          return;
        }
      }
      dualStreamEngine.togglePlayPause();
    },

    nextTrackMini(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (dualStreamEngine.queue.length > 0) {
        dualStreamEngine.nextTrack();
      } else {
        this.swipeLeftPass();
      }
    },

    prevTrackModal(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      dualStreamEngine.prevTrack();
    },

    playPianoFromNowPlaying(e) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      this.launchPianoForCurrentPlayerTrack();
    },

    createRadioFromNowPlaying() {
      this.startRadioFromPlayerTrack();
    },

    openAddToPlaylistFromNowPlaying() {
      this.openPlaylistOrQueueForPlayerTrack();
    },

    toggleNowPlayingQueueDrawer() {
      this.toggleQueueDrawerInModal();
    },

    onNowPlayingScrub(val) {
      const pct = Math.max(0, Math.min(100, Number(val) || 0));
      dualStreamEngine.seekToRatio(pct / 100);
    },

    onTurntablePlatterScratch(e) {
      this.togglePlayPauseMini(e);
    },

    getActiveMusicAudioContext() {
      try {
        if (dualStreamEngine && typeof dualStreamEngine.isPlaying === 'function' && dualStreamEngine.isPlaying()) {
          return (dualStreamEngine._masterFxBus && dualStreamEngine._masterFxBus.ctx) ? dualStreamEngine._masterFxBus.ctx : null;
        }
      } catch (_) {}
      return null;
    }
  };

  window.DiscoverHomeApp = DiscoverHomeApp;
})();


