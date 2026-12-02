/* Radio Mode, playback, native bridge, and diagnostics. */
const appDiagnostics = [];
const APP_DIAGNOSTICS_LIMIT = 250;
const APP_DIAGNOSTIC_ENTRY_LIMIT = 6000;
const APP_DIAGNOSTICS_STORAGE_KEY = "archerstudio_app_diagnostics_v2";
let appDiagnosticsPersistTimer = 0;
let appDiagnosticsStorageAvailable = true;
let appDiagnosticsStorageWarningShown = false;
let appDiagnosticsStorageInitError = null;

try {
    const saved = sessionStorage.getItem(APP_DIAGNOSTICS_STORAGE_KEY);
    if (saved) {
        const savedDiagnostics = JSON.parse(saved);
        if (Array.isArray(savedDiagnostics)) {
            appDiagnostics.push(...savedDiagnostics.filter(entry => typeof entry === "string").slice(-APP_DIAGNOSTICS_LIMIT));
        }
    }
} catch (error) {
    appDiagnosticsStorageInitError = error;
    try {
        sessionStorage.removeItem(APP_DIAGNOSTICS_STORAGE_KEY);
    } catch (storageError) {
        appDiagnosticsStorageAvailable = false;
        appDiagnosticsStorageInitError = storageError;
    }
}

function isSensitiveDiagnosticKey(key) {
    return /^(authorization|password|passcode|access[_-]?token|refresh[_-]?token|api[_-]?key|anon[_-]?key|secret|email|room[_-]?code|invite[_-]?code|host[_-]?token)$/i.test(String(key || ""));
}

function redactDiagnosticText(value) {
    return String(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/(["']?(?:authorization|password|passcode|access[_-]?token|refresh[_-]?token|api[_-]?key|anon[_-]?key|secret|email|room[_-]?code|invite[_-]?code|host[_-]?token)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^,\s}&]+)/gi, "$1[REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
    .replace(/\b[A-F0-9]{32}\b/gi, "[REDACTED_ROOM_CODE]")
    .replace(/https?:\/\/[^\s"'<>]+/g, value => {
        const trailing = value.match(/[),.;]+$/);
        const suffix = trailing ? trailing[0] : "";
        const candidate = suffix ? value.slice(0, -suffix.length) : value;
        try {
            const url = new URL(candidate);
            return `${url.origin}${url.pathname}${url.search || url.hash ? "?[redacted]" : ""}${suffix}`;
        } catch (error) {
            return value;
        }
    });
}

function formatDiagnosticValue(value) {
    if (typeof value === "string") return redactDiagnosticText(value);
    try {
        const seen = new WeakSet();
        const serialized = JSON.stringify(value, (key, item) => {
            if (isSensitiveDiagnosticKey(key)) return "[REDACTED]";
            if (item instanceof Error) {
                const details = { name: item.name, message: item.message, stack: item.stack };
                if (item.cause !== undefined) details.cause = item.cause;
                if (item.errors !== undefined) details.errors = item.errors;
                return details;
            }
            if (typeof item === "bigint") return `${item}n`;
            if (typeof item === "function") return `[Function ${item.name || "anonymous"}]`;
            if (item && typeof item === "object") {
                if (seen.has(item)) return "[Circular]";
                seen.add(item);
            }
            return item;
        }, 2);
        return redactDiagnosticText(serialized === undefined ? String(value) : serialized);
    } catch (error) {
        return redactDiagnosticText(String(value));
    }
}

function renderAppDiagnostics() {
    const output = document.getElementById("app-diagnostics-log");
    if (!output || output.hidden) return;
    output.textContent = appDiagnostics.length
    ? appDiagnostics.join("\n")
    : "No diagnostics recorded yet.";
    output.scrollTop = output.scrollHeight;
}

function scheduleAppDiagnosticsPersistence() {
    if (!appDiagnosticsStorageAvailable || appDiagnosticsPersistTimer) return;
    appDiagnosticsPersistTimer = window.setTimeout(() => {
        appDiagnosticsPersistTimer = 0;
        try {
            sessionStorage.setItem(APP_DIAGNOSTICS_STORAGE_KEY, JSON.stringify(appDiagnostics));
        } catch (error) {
            appDiagnosticsStorageAvailable = false;
            if (!appDiagnosticsStorageWarningShown) {
                appDiagnosticsStorageWarningShown = true;
                appDiagnostics.push(`[${new Date().toISOString()}] WARN: Could not persist app logs in this tab: ${formatDiagnosticValue(error)}`);
                if (appDiagnostics.length > APP_DIAGNOSTICS_LIMIT) appDiagnostics.shift();
                renderAppDiagnostics();
            }
        }
    }, 250);
}

function diagnosticCallsite() {
    const stack = new Error().stack;
    return stack ? stack.split("\n").slice(3, 10).join("\n") : "";
}

function logAppDiagnostic(level, ...values) {
    const severity = String(level || "info").toUpperCase();
    const details = values.map(formatDiagnosticValue).join(" ");
    const callsite = /^(ERROR|WARN)$/.test(severity) ? diagnosticCallsite() : "";
    const entry = `[${new Date().toISOString()}] ${severity}: ${details}${callsite ? `\nCall site:\n${redactDiagnosticText(callsite)}` : ""}`
    .slice(0, APP_DIAGNOSTIC_ENTRY_LIMIT);
    appDiagnostics.push(entry);
    if (appDiagnostics.length > APP_DIAGNOSTICS_LIMIT) appDiagnostics.shift();
    renderAppDiagnostics();
    scheduleAppDiagnosticsPersistence();
}

window.logAppDiagnostic = logAppDiagnostic;
window.reportAppError = function (context, error, details) {
    logAppDiagnostic("error", context || "Application error", details || "", error);
};

["log", "info", "debug", "warn", "error"].forEach(level => {
    if (typeof console[level] !== "function" || console[level].__appDiagnosticsWrapped) return;
    const original = console[level].bind(console);
    const wrapped = (...values) => {
        original(...values);
        try {
            logAppDiagnostic(level, ...values);
        } catch (error) {
            original("Application diagnostics recorder failed.", error);
        }
    };
    wrapped.__appDiagnosticsWrapped = true;
    console[level] = wrapped;
});

if (typeof console.assert === "function" && !console.assert.__appDiagnosticsWrapped) {
    const originalAssert = console.assert.bind(console);
    const wrappedAssert = (condition, ...values) => {
        originalAssert(condition, ...values);
        if (!condition) logAppDiagnostic("error", "Console assertion failed", ...values);
    };
    wrappedAssert.__appDiagnosticsWrapped = true;
    console.assert = wrappedAssert;
}

window.addEventListener("error", event => {
    logAppDiagnostic("error", "Uncaught JavaScript error", {
        message: event.message || "Uncaught application error",
        source: event.filename || "",
        line: event.lineno || 0,
        column: event.colno || 0,
        error: event.error || null
    });
});

document.addEventListener("error", event => {
    const target = event.target;
    if (!target || target === window) return;
    logAppDiagnostic("error", "Resource failed to load", {
        tag: target.tagName || "unknown",
        id: target.id || "",
        url: target.src || target.href || ""
    });
}, true);

window.addEventListener("unhandledrejection", event => {
    logAppDiagnostic("error", "Unhandled promise rejection", event.reason);
});

document.addEventListener("securitypolicyviolation", event => {
    logAppDiagnostic("warn", "Content security policy violation", {
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
        source: event.sourceFile,
        line: event.lineNumber
    });
});

function diagnosticRequestInfo(input, init) {
    const rawUrl = typeof input === "string" ? input : input && input.url;
    const method = init && init.method || input && input.method || "GET";
    let url = String(rawUrl || "");
    try {
        const parsed = new URL(url, location.href);
        url = `${parsed.origin}${parsed.pathname}${parsed.search ? "?[redacted]" : ""}`;
    } catch (error) {
        url = redactDiagnosticText(url);
    }
    return { method: String(method).toUpperCase(), url };
}

if (typeof window.fetch === "function" && !window.fetch.__appDiagnosticsWrapped) {
    const originalFetch = window.fetch;
    const diagnosticFetch = function (input, init) {
        const request = diagnosticRequestInfo(input, init);
        const startedAt = Date.now();
        let pending;
        try {
            pending = originalFetch.apply(this, arguments);
        } catch (error) {
            logAppDiagnostic("error", "Fetch threw before starting", Object.assign({}, request, { error }));
            throw error;
        }
        return Promise.resolve(pending).then(response => {
            if (!response.ok) {
                logAppDiagnostic(response.status >= 500 ? "error" : "warn", "Fetch returned an HTTP error", Object.assign({}, request, {
                    status: response.status,
                    statusText: response.statusText,
                    durationMs: Date.now() - startedAt
                }));
            }
            return response;
        }, error => {
            logAppDiagnostic("error", "Fetch request failed", Object.assign({}, request, {
                durationMs: Date.now() - startedAt,
                error
            }));
            throw error;
        });
    };
    diagnosticFetch.__appDiagnosticsWrapped = true;
    window.fetch = diagnosticFetch;
}

if (appDiagnosticsStorageInitError) {
    logAppDiagnostic("warn", "Could not restore previous app logs from this tab", appDiagnosticsStorageInitError);
}

function clearAppDiagnostics() {
    appDiagnostics.length = 0;
    renderAppDiagnostics();
    try {
        sessionStorage.removeItem(APP_DIAGNOSTICS_STORAGE_KEY);
    } catch (error) {
        logAppDiagnostic("warn", "Could not clear persisted app logs", error);
    }
}

function toggleAppDiagnostics() {
    const output = document.getElementById("app-diagnostics-log");
    const toggle = document.getElementById("app-diagnostics-toggle");
    if (!output || !toggle) return;
    const isExpanded = toggle.getAttribute("aria-expanded") === "true";
    output.hidden = isExpanded;
    toggle.setAttribute("aria-expanded", String(!isExpanded));
    toggle.textContent = isExpanded ? "Show logs" : "Hide logs";
    if (!isExpanded) renderAppDiagnostics();
}

function copyAppDiagnostics() {
    const text = appDiagnostics.join("\n") || "No diagnostics recorded yet.";
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
            () => showToast("Diagnostics copied"),
            error => {
                logAppDiagnostic("error", "Unable to copy diagnostics", error);
                showToast("Could not copy diagnostics");
            }
        );
        return;
    }
    
    const input = document.createElement("textarea");
    input.value = text;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    try {
        const copied = document.execCommand("copy");
        input.remove();
        if (copied) showToast("Diagnostics copied");
        else {
            logAppDiagnostic("warn", "Clipboard copy is unavailable in this browser");
            showToast("Could not copy diagnostics");
        }
    } catch (error) {
        input.remove();
        logAppDiagnostic("error", "Fallback diagnostics copy failed", error);
        showToast("Could not copy diagnostics");
    }
}


// LIVE STREAMING RADIO API (Radio Browser API + Synth Fallback)
// =========================================================================
const RADIO_API_ENDPOINTS = [
    "https://de1.api.radio-browser.info/json/stations/search",
    "https://nl1.api.radio-browser.info/json/stations/search",
    "https://at1.api.radio-browser.info/json/stations/search"
];

/* FAVORITE RADIOS & DEAD STREAM PRUNING */
const LS_MUSIC_VOL = "fw_music_vol_v1";
const LS_FAV_RADIOS = "fw_fav_radios_v1";
const LS_RADIO_SETTINGS = "fw_radio_settings_v1";
const LS_RADIO_CACHE = "fw_radio_cache_v1";

const RADIO_FILTERS = ["all", "filipino", "english", "lofi", "favorites"];

function normalizeRadioUrl(value) {
    if (typeof value !== "string") return "";
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
    } catch (e) {
        return "";
    }
}

function normalizeRadioStation(item) {
    if (!item || typeof item !== "object") return null;
    const url = normalizeRadioUrl(item.url);
    if (!url) return null;
    return {
        name: String(item.name || "Radio station").trim().slice(0, 100),
        url,
        country: String(item.country || "").trim().slice(0, 48),
        category: ["filipino", "english", "lofi"].includes(item.category) ? item.category : "all",
        language: String(item.language || "").trim().slice(0, 80)
    };
}

function loadFavoriteRadios() {
    const saved = lsGet(LS_FAV_RADIOS, []);
    if (!Array.isArray(saved)) return [];
    const seen = new Set();
    return saved.reduce((stations, item) => {
        const station = normalizeRadioStation(item);
        if (!station || seen.has(station.url)) return stations;
        seen.add(station.url);
        stations.push(station);
        return stations;
    }, []);
}

function loadRadioDirectoryCache() {
    const saved = lsGet(LS_RADIO_CACHE, null);
    if (!saved || typeof saved !== "object" || !Array.isArray(saved.stations)) return [];
    const savedAt = Number(saved.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0 || Date.now() - savedAt > 30 * 24 * 60 * 60 * 1000) return [];
    const seen = new Set();
    return saved.stations.reduce((stations, item) => {
        const station = normalizeRadioStation(item);
        if (!station || seen.has(station.url)) return stations;
        seen.add(station.url);
        stations.push(station);
        return stations;
    }, []);
}

function loadRadioSettings() {
    const saved = lsGet(LS_RADIO_SETTINGS, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
}

function persistRadioSettings() {
    lsSet(LS_RADIO_SETTINGS, {
        filter: radioStationFilter,
        selectedUrl: selectedRadioUrl,
        autoDJ: radioAutoDJ
    });
}

function persistRadioDirectory() {
    lsSet(LS_RADIO_CACHE, {
        savedAt: Date.now(),
        stations: radioStations.slice(0, 120)
    });
}

let audioCtx = null;
let radioAudio = null;
let favoriteRadios = [];
let deadRadioUrls = new Set();
let radioStationFilter = "all";
let selectedRadioUrl = "";
let radioStations = [];
let currentStationIdx = 0;
let radioDirectoryLoaded = false;
let radioDirectoryPromise = null;
let radioAutoDJ = false;
let radioAutoDJTimer = null;
let radioSleepTimer = null;
let radioIsPaused = false;
let musicPlaying = false;
let musicVolume = 0.4;
let usingSynthFallback = false;
let musicTimer = null;
let chordStep = 0;
let radioModuleInitialized = false;

function initializeRadioModule() {
    if (radioModuleInitialized) return;
    const storedRadioSettings = loadRadioSettings();
    radioStationFilter = RADIO_FILTERS.includes(storedRadioSettings.filter) ? storedRadioSettings.filter : "all";
    selectedRadioUrl = normalizeRadioUrl(storedRadioSettings.selectedUrl);
    favoriteRadios = loadFavoriteRadios();
    radioStations = Array.from(new Map(loadRadioDirectoryCache().concat(favoriteRadios).map(station => [station.url, station])).values());
    currentStationIdx = Math.max(0, radioStations.findIndex(station => station.url === selectedRadioUrl));
    radioAutoDJ = storedRadioSettings.autoDJ === true;
    const storedVolumeValue = lsGet(LS_MUSIC_VOL, 0.4);
    const storedVolume = (typeof storedVolumeValue === "number" || (typeof storedVolumeValue === "string" && storedVolumeValue.trim())) ? Number(storedVolumeValue) : NaN;
    musicVolume = Number.isFinite(storedVolume) ? Math.max(0, Math.min(1, storedVolume > 1 ? storedVolume / 100 : storedVolume)) : 0.4;
    radioModuleInitialized = true;
}

function isStationFavorite(url) {
    return favoriteRadios.some(f => f.url === url);
}


function toggleFavoriteRadio(station, e) {
    if (e) e.stopPropagation();
    if (!station || !station.url) return;
    const exists = isStationFavorite(station.url);
    if (exists) {
        favoriteRadios = favoriteRadios.filter(f => f.url !== station.url);
        showToast(`Removed from favorites: ${station.name}`);
    } else {
        favoriteRadios = [{
            name: station.name,
            url: station.url,
            country: station.country || "",
            category: station.category || "all",
            language: station.language || ""
        }].concat(favoriteRadios);
        showToast(`★ Saved favorite: ${station.name}`);
    }
    lsSet(LS_FAV_RADIOS, favoriteRadios);
    sortStationsWithFavorites();
    renderRadioStationList();
}

function sortStationsWithFavorites() {
    const activeUrl = radioStations[currentStationIdx]?.url;
    const favUrls = new Set(favoriteRadios.map(f => f.url));
    radioStations.sort((a, b) => Number(favUrls.has(b.url)) - Number(favUrls.has(a.url)));
    if (activeUrl) {
        const newIdx = radioStations.findIndex(s => s.url === activeUrl);
        if (newIdx !== -1) currentStationIdx = newIdx;
    }
}

function pruneBrokenStation(station) {
    if (!station || !station.url) {
        logAppDiagnostic("warn", "Skipped pruning broken radio station", {
            reason: "missing station or station URL"
        });
        return;
    }
    if (radioStations.length <= 20) {
        logAppDiagnostic("warn", "Skipped pruning broken radio station", {
            reason: "station list must remain at least 20 entries",
            station: station.name || "",
            count: radioStations.length
        });
        return;
    }
    deadRadioUrls.add(station.url);
    radioStations = radioStations.filter(s => s.url !== station.url);
    if (currentStationIdx >= radioStations.length) currentStationIdx = 0;
    selectedRadioUrl = radioStations[currentStationIdx]?.url || "";
    persistRadioDirectory();
    renderRadioStationList();
    persistRadioSettings();
}
const LOFI_CHORDS = [
    [261.63, 329.63, 392.00, 493.88],
    [220.00, 261.63, 329.63, 392.00],
    [293.66, 349.23, 440.00, 523.25],
    [196.00, 246.94, 293.66, 349.23]
];

function playChord(freqs) {
    if (!audioCtx || !musicPlaying) return;
    const now = audioCtx.currentTime;
    freqs.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(680, now);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.025 * musicVolume), now + idx * 0.04 + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.04);
        osc.stop(now + 2.6);
    });
}

function startSynthFallback(reason = "Offline chill synth ♪") {
    usingSynthFallback = true;
    if (radioAudio) {
        radioAudio.pause();
        radioAudio.removeAttribute("src");
    }
    if (!audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContext();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    clearInterval(musicTimer);
    playChord(LOFI_CHORDS[chordStep % LOFI_CHORDS.length]);
    chordStep++;
    musicTimer = setInterval(() => {
        playChord(LOFI_CHORDS[chordStep % LOFI_CHORDS.length]);
        chordStep++;
    }, 2600);
    updateMuteIcon(reason);
}

function stopSynthFallback() {
    usingSynthFallback = false;
    clearInterval(musicTimer);
    musicTimer = null;
}

const RADIO_FEATURED_NAMES = {
    filipino: ["love radio", "barangay ls", "yes fm", "wish 107.5", "dzmm", "dzbb"],
    english: ["magic 89.9", "easy rock", "jam 88.3", "rj 100", "bbc radio", "capital fm"],
    lofi: ["lofi girl", "chillhop", "box lofi", "lofi radio"]
};

const RADIO_ENGLISH_COUNTRIES = new Set(["US", "GB", "CA", "AU", "NZ", "IE"]);

function stationHasLanguage(station, category) {
    const values = [station.language, station.languagecodes]
    .filter(Boolean)
    .join(",")
    .toLowerCase()
    .split(/[,;|/]+/)
    .map(value => value.trim())
    .filter(Boolean);
    const country = String(station.countrycode || station.country || "").toUpperCase();
    if (category === "filipino") {
        return country === "PH" || values.some(value => ["filipino", "fil", "tagalog", "tgl", "tl"].includes(value));
    }
    if (category === "english") {
        if (values.some(value => value === "english" || value === "eng" || value === "en" || value.includes("english"))) return true;
        return values.length === 0 && RADIO_ENGLISH_COUNTRIES.has(country);
    }
    return true;
}

function stationMatchesRadioFilter(station, filter) {
    if (filter === "all") return true;
    if (filter === "favorites") return isStationFavorite(station.url);
    if (station.category === filter) return true;
    return filter === "filipino" || filter === "english"
    ? stationHasLanguage(station, filter)
    : false;
}

async function fetchRadioStations(force = false) {
    if (radioDirectoryLoaded && !force) return radioStations;
    if (radioDirectoryPromise) return radioDirectoryPromise;
    
    radioDirectoryLoaded = false;
    radioDirectoryPromise = (async function () {
        const perCategory = 24;
        const common = {
            limit: "100",
            order: "clickcount",
            reverse: "true",
            hidebroken: "true",
            is_https: "true"
        };
        const categories = [
            { id: "filipino", label: "Filipino", query: { ...common, countrycode: "PH" } },
            { id: "filipino", label: "Filipino", query: { ...common, language: "filipino" } },
            { id: "filipino", label: "Filipino", query: { ...common, language: "tagalog" } },
            { id: "english", label: "English", query: { ...common, language: "english" } },
            { id: "english", label: "English", query: { ...common, countrycode: "US" } },
            { id: "english", label: "English", query: { ...common, countrycode: "GB" } },
            { id: "english", label: "English", query: { ...common, countrycode: "CA" } },
            { id: "english", label: "English", query: { ...common, countrycode: "AU" } },
            { id: "english", label: "English", query: { ...common, countrycode: "NZ" } },
            { id: "english", label: "English", query: { ...common, countrycode: "IE" } },
            { id: "lofi", label: "Lo-Fi", query: { ...common, tag: "lofi" } }
        ];
        
        function rank(list, category) {
            const featured = RADIO_FEATURED_NAMES[category.id] || [];
            const seenNames = new Set();
            return list
            .filter(station => station && typeof station.name === "string" &&
                station.name.trim() && normalizeRadioUrl(station.url_resolved))
                .filter(station => !station.url_resolved.toLowerCase().endsWith(".m3u8"))
                .filter(station => stationHasLanguage(station, category.id))
                .filter(station => {
                    const key = station.name.toLowerCase().replace(/[^a-z0-9]/g, "");
                    if (!key || seenNames.has(key)) return false;
                    seenNames.add(key);
                    return true;
                })
                .map(station => {
                    const name = station.name.trim();
                    const isFeatured = featured.some(item => name.toLowerCase().includes(item));
                    const score = (isFeatured ? 1000000 : 0) +
                    (Number(station.clickcount) || 0) +
                    (Number(station.votes) || 0) * 5 +
                    (Number(station.clicktrend) || 0) * 2 +
                    (Number(station.bitrate) >= 96 ? 50 : 0);
                    return { station, score };
                })
                .sort((a, b) => b.score - a.score)
                .slice(0, perCategory)
                .map(({ station }) => ({
                    name: station.name.trim().slice(0, 100),
                    url: normalizeRadioUrl(station.url_resolved),
                    country: String(station.countrycode || "").trim().slice(0, 48),
                    category: category.id,
                    language: String(station.language || station.languagecodes || "").trim().slice(0, 80)
                }));
            }
            
            async function queryCategory(category) {
                const params = new URLSearchParams(category.query);
                for (const base of RADIO_API_ENDPOINTS) {
                    const controller = new AbortController();
                    const timeout = setTimeout(() => controller.abort(), 5000);
                    try {
                        const response = await fetch(`${base}?${params.toString()}`, { signal: controller.signal });
                        clearTimeout(timeout);
                        if (!response.ok) {
                            logAppDiagnostic("warn", "Radio directory HTTP response", base, response.status);
                            continue;
                        }
                        const data = await response.json();
                        const stations = rank(Array.isArray(data) ? data : [], category);
                        if (stations.length) return stations;
                    } catch (e) {
                        clearTimeout(timeout);
                        logAppDiagnostic("warn", "Radio directory request failed", base, e);
                    }
                }
                logAppDiagnostic("warn", "No stations discovered for category", category.label);
                return [];
            }
            
            const buckets = await Promise.all(categories.map(queryCategory));
            const seenUrls = new Set();
            const discovered = [];
            const maxLength = Math.max(0, ...buckets.map(bucket => bucket.length));
            for (let i = 0; i < maxLength; i++) {
                for (const bucket of buckets) {
                    const station = bucket[i];
                    if (station && !seenUrls.has(station.url)) {
                        seenUrls.add(station.url);
                        discovered.push(station);
                    }
                }
            }
            
            const combinedByUrl = new Map();
            for (const station of radioStations) {
                if (!deadRadioUrls.has(station.url)) combinedByUrl.set(station.url, { ...station });
            }
            for (const station of favoriteRadios) {
                if (!deadRadioUrls.has(station.url)) combinedByUrl.set(station.url, { ...station });
            }
            for (const station of discovered) {
                if (deadRadioUrls.has(station.url)) continue;
                const saved = combinedByUrl.get(station.url);
                combinedByUrl.set(station.url, saved
                    ? { ...station, ...saved, category: station.category, language: station.language }
                    : station);
                }
                
                const activeUrl = radioStations[currentStationIdx]?.url || selectedRadioUrl;
                radioStations = Array.from(combinedByUrl.values());
                const preferredIndex = radioStations.findIndex(station => station.url === selectedRadioUrl);
                const activeIndex = radioStations.findIndex(station => station.url === activeUrl);
                currentStationIdx = preferredIndex >= 0 ? preferredIndex : Math.max(0, activeIndex);
                selectedRadioUrl = radioStations[currentStationIdx]?.url || "";
                sortStationsWithFavorites();
                radioDirectoryLoaded = true;
                persistRadioDirectory();
                persistRadioSettings();
                renderRadioStationList();
                updateRadioModeUI();
                pushRadioStateToNative();
                return radioStations;
            })();
            
            try {
                return await radioDirectoryPromise;
            } finally {
                radioDirectoryPromise = null;
            }
        }
        
        function setRadioStationFilter(filter) {
            if (!RADIO_FILTERS.includes(filter)) return;
            radioStationFilter = filter;
            persistRadioSettings();
            renderRadioStationList();
        }
        
        function renderRadioStationFilters() {
            document.querySelectorAll("[data-radio-filter]").forEach(button => {
                const selected = button.dataset.radioFilter === radioStationFilter;
                button.classList.toggle("active", selected);
                button.setAttribute("aria-pressed", String(selected));
            });
        }
        
        function renderRadioStationList() {
            const list = document.getElementById("radio-station-list");
            if (!list) return;
            list.replaceChildren();
            renderRadioStationFilters();
            
            const search = (document.getElementById("radio-search-input")?.value || "").trim().toLowerCase();
            const visibleStations = radioStations.filter(station => {
                const matchesFilter = stationMatchesRadioFilter(station, radioStationFilter);
                const searchable = `${station.name} ${station.country} ${station.language}`.toLowerCase();
                return matchesFilter && (!search || searchable.includes(search));
            });
            
            if (visibleStations.length === 0) {
                const empty = document.createElement("p");
                empty.className = "radio-empty-state";
                empty.textContent = radioStationFilter === "favorites" && !search
                ? "No favorites yet. Tap the star on a station to save it."
                : radioDirectoryLoaded
                ? "No stations match this filter."
                : "Loading stations…";
                list.appendChild(empty);
                return;
            }
            
            const activeUrl = radioStations[currentStationIdx]?.url;
            visibleStations.forEach(station => {
                const realIndex = radioStations.findIndex(item => item.url === station.url);
                const isFav = isStationFavorite(station.url);
                const option = document.createElement("div");
                option.className = "radio-station-option" + (station.url === activeUrl ? " active" : "");
                option.setAttribute("role", "listitem");
                
                const select = document.createElement("button");
                select.type = "button";
                select.className = "radio-station-select";
                select.setAttribute("aria-pressed", String(station.url === activeUrl));
                select.addEventListener("click", () => selectRadioStation(realIndex));
                
                const details = document.createElement("span");
                details.className = "radio-station-details";
                const name = document.createElement("strong");
                name.textContent = station.name;
                details.appendChild(name);
                const metadata = document.createElement("small");
                const category = station.category === "filipino" ? "Filipino" :
                station.category === "english" ? "English" :
                station.category === "lofi" ? "Lo-Fi · Worldwide" : "Saved station";
                metadata.textContent = [category, station.country].filter(Boolean).join(" · ");
                details.appendChild(metadata);
                select.appendChild(details);
                option.appendChild(select);
                
                const star = document.createElement("button");
                star.type = "button";
                star.className = "radio-fav-btn" + (isFav ? " is-fav" : "");
                star.textContent = isFav ? "★" : "☆";
                star.title = isFav ? "Remove from favorites" : "Add to favorites";
                star.setAttribute("aria-label", star.title);
                star.addEventListener("click", (e) => toggleFavoriteRadio(station, e));
                option.appendChild(star);
                list.appendChild(option);
            });
        }
        
        function selectRadioStation(index) {
            if (!Number.isInteger(index) || index < 0 || index >= radioStations.length) return;
            currentStationIdx = index;
            radioIsPaused = false;
            selectedRadioUrl = radioStations[index].url;
            persistRadioSettings();
            renderRadioStationList();
            if (!musicPlaying) {
                musicPlaying = true;
                syncRadioAutoDJTimer();
                const slider = document.getElementById("music-volume-slider");
                const value = document.getElementById("music-volume-val");
                if (slider) slider.value = Math.round(musicVolume * 100);
                if (value) value.textContent = Math.round(musicVolume * 100) + "%";
            }
            updateMuteIcon(`Connecting: ${radioStations[index].name}...`);
            playCurrentStation(0);
        }
        
        async function playCurrentStation(attempt = 0) {
            if (!musicPlaying) return;
            let stations;
            if (radioDirectoryLoaded) {
                stations = radioStations;
            } else if (radioStations.length) {
                stations = radioStations;
                fetchRadioStations().catch(error => console.error("Unable to refresh radio stations.", error));
            } else {
                stations = await fetchRadioStations();
            }
            if (!musicPlaying) return;
            
            if (stations.length === 0 || attempt >= Math.min(4, stations.length)) {
                logAppDiagnostic("error", "No playable stations remain", { count: stations.length, attempt });
                startSynthFallback("Offline chill synth ♪");
                return;
            }
            
            stopSynthFallback();
            const station = stations[currentStationIdx % stations.length];
            updateMuteIcon(`Connecting: ${station.name}...`);
            logAppDiagnostic("info", "Connecting to radio station", station.name, new URL(station.url).host, `attempt ${attempt + 1}`);
            
            if (!radioAudio) {
                radioAudio = new Audio();
                radioAudio.preload = "none";
            }
            
            radioAudio.volume = musicVolume;
            radioAudio.src = station.url;
            
            let settled = false;
            const failTimeout = setTimeout(() => {
                if (settled || !musicPlaying) return;
                settled = true;
                logAppDiagnostic("error", "Radio stream timed out", station.name, new URL(station.url).host);
                pruneBrokenStation(station);
                playCurrentStation(attempt + 1);
            }, 7000);
            
            radioAudio.onplaying = () => {
                clearTimeout(failTimeout);
                settled = true;
                if (!musicPlaying) return;
                logAppDiagnostic("info", "Radio stream is playing", station.name);
                const tag = station.country ? ` (${station.country})` : "";
                updateMuteIcon(`Live: ${station.name}${tag}`);
            };
            
            radioAudio.onwaiting = () => {
                logAppDiagnostic("warn", "Radio stream is buffering", station.name);
            };
            radioAudio.onstalled = () => {
                logAppDiagnostic("warn", "Radio stream stalled", station.name);
            };
            
            radioAudio.onerror = () => {
                clearTimeout(failTimeout);
                if (settled || !musicPlaying) return;
                settled = true;
                logAppDiagnostic("error", "Radio media error", station.name, radioAudio.error
                    ? { code: radioAudio.error.code, message: radioAudio.error.message }
                    : "No MediaError details");
                    pruneBrokenStation(station);
                    playCurrentStation(attempt + 1);
                };
                
                try {
                    await radioAudio.play();
                } catch (err) {
                    clearTimeout(failTimeout);
                    logAppDiagnostic("error", "audio.play() rejected", err);
                    if (!settled && musicPlaying) {
                        settled = true;
                        if (err && err.name === "NotAllowedError") {
                            musicPlaying = false;
                            clearInterval(radioAutoDJTimer);
                            radioAutoDJTimer = null;
                            updateMuteIcon("Tap Play to allow radio audio");
                            return;
                        }
                        pruneBrokenStation(station);
                        playCurrentStation(attempt + 1);
                    }
                }
            }
            
            function setMusicVolume(val) {
                const parsed = Number(val);
                musicVolume = Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed / 100)) : 0.4;
                lsSet(LS_MUSIC_VOL, musicVolume);
                const label = document.getElementById("music-volume-val");
                if (label) label.textContent = Math.round(musicVolume * 100) + "%";
                if (radioAudio) radioAudio.volume = musicVolume;
            }
            
            function syncRadioAutoDJTimer() {
                clearInterval(radioAutoDJTimer);
                radioAutoDJTimer = null;
                if (!radioAutoDJ || !musicPlaying || radioIsPaused) return;
                radioAutoDJTimer = setInterval(() => {
                    if (musicPlaying && radioStations.length > 1) {
                        const randomIndex = Math.floor(Math.random() * radioStations.length);
                        currentStationIdx = randomIndex === currentStationIdx
                        ? (randomIndex + 1) % radioStations.length
                        : randomIndex;
                        selectRadioStation(currentStationIdx);
                    }
                }, 12 * 60 * 1000);
            }
            
            function nextRadioStation() {
                if (!radioStations.length) {
                    if (!musicPlaying) toggleMusic();
                    return;
                }
                currentStationIdx = (currentStationIdx + 1) % radioStations.length;
                selectRadioStation(currentStationIdx);
                showToast(`📻 ${radioStations[currentStationIdx].name}`);
            }
            
            function prevRadioStation() {
                if (!radioStations.length) {
                    if (!musicPlaying) toggleMusic();
                    return;
                }
                currentStationIdx = (currentStationIdx - 1 + radioStations.length) % radioStations.length;
                selectRadioStation(currentStationIdx);
                showToast(`📻 ${radioStations[currentStationIdx].name}`);
            }
            
            function toggleRadioAutoDJ() {
                radioAutoDJ = !radioAutoDJ;
                persistRadioSettings();
                const btn = document.getElementById("radio-mode-autodj-btn");
                if (btn) {
                    btn.textContent = radioAutoDJ ? "Auto-DJ on" : "Auto-DJ off";
                    btn.classList.toggle("btn-accent", radioAutoDJ);
                    btn.setAttribute("aria-pressed", String(radioAutoDJ));
                }
                if (radioAutoDJ) {
                    if (!musicPlaying || radioIsPaused) toggleMusic();
                    syncRadioAutoDJTimer();
                    showToast("Auto-DJ enabled (rotates every 12m)");
                } else {
                    syncRadioAutoDJTimer();
                    showToast("Auto-DJ turned off");
                }
            }
            
            function setRadioSleepTimer(minsStr) {
                const parsed = Number(minsStr);
                const mins = Number.isFinite(parsed) ? Math.max(0, Math.min(240, parsed)) : 0;
                clearTimeout(radioSleepTimer);
                radioSleepTimer = null;
                if (mins <= 0) {
                    showToast("Sleep timer off");
                    return;
                }
                if (!musicPlaying) toggleMusic();
                radioSleepTimer = setTimeout(() => {
                    if (musicPlaying) toggleMusic();
                    const sel = document.getElementById("radio-sleep-select");
                    if (sel) sel.value = "0";
                    radioSleepTimer = null;
                    showToast("Sleep timer finished · Radio stopped");
                }, mins * 60 * 1000);
                showToast(`Radio will stop in ${mins} min`);
            }
            
            function updateRadioModeUI(status = "") {
                const station = radioStations[currentStationIdx];
                const title = document.getElementById("radio-mode-title");
                const state = document.getElementById("radio-mode-state");
                const meta = document.getElementById("radio-mode-meta");
                const playButton = document.getElementById("radio-mode-play-btn");
                const playLabel = document.getElementById("radio-mode-play-label");
                const autoDJButton = document.getElementById("radio-mode-autodj-btn");
                const toolButton = document.getElementById("radio-tool-btn");
                const wallButton = document.getElementById("wall-radio-btn");
                
                if (title) title.textContent = station ? station.name : "Choose a station";
                if (state) state.textContent = status || (musicPlaying ? "Radio is playing" : "Ready when you are");
                if (meta) {
                    meta.textContent = usingSynthFallback
                    ? "Offline chill synth"
                    : station
                    ? [station.category === "filipino" ? "Filipino" : station.category === "english" ? "English" : station.category === "lofi" ? "Lo-Fi · Worldwide" : "Saved station", station.country].filter(Boolean).join(" · ")
                    : "Filipino · English · Lo-Fi worldwide";
                }
                if (playButton) {
                    const isPlaying = musicPlaying && !radioIsPaused;
                    const waitingForStations = !radioDirectoryLoaded && radioStations.length === 0;
                    playButton.disabled = waitingForStations;
                    playButton.classList.toggle("is-playing", isPlaying);
                    playButton.setAttribute("aria-pressed", String(isPlaying));
                    playButton.setAttribute("aria-label", waitingForStations ? "Loading stations" : radioIsPaused ? "Resume radio" : musicPlaying ? "Stop radio" : "Play radio");
                }
                if (playLabel) playLabel.textContent = !radioDirectoryLoaded && radioStations.length === 0 ? "Loading…" : radioIsPaused ? "Resume" : musicPlaying ? "Stop" : "Play";
                const volumeSlider = document.getElementById("music-volume-slider");
                const volumeLabel = document.getElementById("music-volume-val");
                if (volumeSlider) volumeSlider.value = String(Math.round(musicVolume * 100));
                if (volumeLabel) volumeLabel.textContent = Math.round(musicVolume * 100) + "%";
                if (autoDJButton) {
                    autoDJButton.textContent = radioAutoDJ ? "Auto-DJ on" : "Auto-DJ off";
                    autoDJButton.classList.toggle("btn-accent", radioAutoDJ);
                    autoDJButton.setAttribute("aria-pressed", String(radioAutoDJ));
                }
                if (toolButton) {
                    const isPlaying = musicPlaying && !radioIsPaused;
                    toolButton.classList.toggle("is-playing", isPlaying);
                    toolButton.setAttribute("aria-pressed", String(isPlaying));
                    toolButton.setAttribute("aria-label", radioIsPaused ? "Resume radio and open Radio Mode" : musicPlaying ? "Open radio controls" : "Play radio and open Radio Mode");
                }
                if (wallButton) {
                    const isPlaying = musicPlaying && !radioIsPaused;
                    wallButton.classList.toggle("is-playing", isPlaying);
                    wallButton.setAttribute("aria-pressed", String(isPlaying));
                    wallButton.setAttribute("aria-label", radioIsPaused ? "Resume radio and open Radio Mode" : musicPlaying ? "Open radio controls" : "Play radio and open Radio Mode");
                }
            }
            
            function updateMuteIcon(customStatus = null) {
                const btn = document.getElementById("mute-btn");
                const icon = document.getElementById("mute-icon");
                const status = document.getElementById("music-status");
                const volRow = document.getElementById("volume-row");
                const miniPill = document.getElementById("radio-mini-pill");
                const miniTitle = document.getElementById("radio-mini-title");
                
                if (musicPlaying) {
                    if (btn) {
                        btn.classList.add("playing");
                        btn.setAttribute("aria-pressed", "true");
                    }
                    const label = customStatus || "Live Radio Playing";
                    if (status) status.textContent = label;
                    if (volRow) volRow.hidden = false;
                    if (miniPill) miniPill.hidden = false;
                    if (miniTitle) miniTitle.textContent = label.replace(/^Live:\s*/i, "").replace(/\[[^\]]*\]\s*/, "");
                    if (icon) icon.innerHTML = `
                    <path d="M11 5L6 9H2v6h4l5 4V5z"></path>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>`;
                } else {
                    if (btn) {
                        btn.classList.remove("playing");
                        btn.setAttribute("aria-pressed", "false");
                    }
                    if (status) status.textContent = "Off · Tap to tune in";
                    if (volRow) volRow.hidden = false;
                    if (miniPill) miniPill.hidden = true;
                    if (icon) icon.innerHTML = `
                    <path d="M11 5L6 9H2v6h4l5 4V5z"></path>
                    <line x1="23" y1="9" x2="17" y2="15"></line>
                    <line x1="17" y1="9" x2="23" y2="15"></line>`;
                }
                updateRadioModeUI(customStatus || "");
            }
            
            async function toggleMusic() {
                if (!musicPlaying && !radioDirectoryLoaded && radioStations.length === 0) {
                    updateMuteIcon("Loading stations…");
                    fetchRadioStations().then(stations => {
                        if (!musicPlaying) {
                            updateMuteIcon(stations.length ? "Stations ready — tap Play" : "No stations found — tap Play for offline chill");
                        }
                    }).catch(error => {
                        console.error("Unable to load radio stations.", error);
                        if (!musicPlaying) updateMuteIcon("Could not load stations");
                    });
                    return;
                }
                
                musicPlaying = !musicPlaying;
                radioIsPaused = false;
                haptic(8);
                
                if (musicPlaying) {
                    const volSlider = document.getElementById("music-volume-slider");
                    const volVal = document.getElementById("music-volume-val");
                    if (volSlider) volSlider.value = Math.round(musicVolume * 100);
                    if (volVal) volVal.textContent = Math.round(musicVolume * 100) + "%";
                    syncRadioAutoDJTimer();
                    
                    if (radioDirectoryLoaded && radioStations.length === 0) {
                        startSynthFallback("Offline chill synth ♪");
                        showToast("Offline chill synth ♪");
                        return;
                    }
                    
                    updateMuteIcon("Finding stations…");
                    await playCurrentStation(0);
                    if (musicPlaying) showToast("Radio is on ♪");
                } else {
                    clearInterval(radioAutoDJTimer);
                    radioAutoDJTimer = null;
                    if (radioAudio) {
                        radioAudio.pause();
                        radioAudio.removeAttribute("src");
                        radioAudio.load();
                    }
                    stopSynthFallback();
                    updateMuteIcon();
                    showToast("Radio stopped");
                }
            }
            
            function openRadioMode(playIfStopped = false) {
                const modal = document.getElementById("radio-mode-modal");
                if (!modal) return;
                modal.dataset.returnFocusId = document.activeElement?.id || "";
                modal.classList.add("open");
                modal.setAttribute("aria-hidden", "false");
                document.body.classList.add("radio-mode-open");
                const popover = document.getElementById("radio-pop");
                const miniButton = document.getElementById("radio-chip-btn");
                if (popover) popover.hidden = true;
                if (miniButton) miniButton.setAttribute("aria-expanded", "false");
                renderRadioStationList();
                updateRadioModeUI();
                if (!radioDirectoryLoaded) {
                    fetchRadioStations().catch(() => {
                        radioDirectoryLoaded = true;
                        renderRadioStationList();
                        updateMuteIcon("Could not load stations");
                    });
                }
                if (playIfStopped && (!musicPlaying || radioIsPaused)) toggleMusic();
                requestAnimationFrame(() => document.getElementById("radio-mode-close")?.focus());
            }
            
            function closeRadioMode() {
                const modal = document.getElementById("radio-mode-modal");
                if (!modal) return;
                modal.classList.remove("open");
                modal.setAttribute("aria-hidden", "true");
                document.body.classList.remove("radio-mode-open");
                const returnFocus = modal.dataset.returnFocusId && document.getElementById(modal.dataset.returnFocusId);
                if (returnFocus) returnFocus.focus();
            }
            
            function refreshRadioStations() {
                radioDirectoryLoaded = false;
                deadRadioUrls.clear();
                radioStations = favoriteRadios.slice();
                currentStationIdx = Math.max(0, radioStations.findIndex(station => station.url === selectedRadioUrl));
                renderRadioStationList();
                fetchRadioStations(true).catch(() => {
                    radioDirectoryLoaded = true;
                    renderRadioStationList();
                    updateMuteIcon("Could not load stations");
                });
            }
            
            document.addEventListener("keydown", event => {
                const modal = document.getElementById("radio-mode-modal");
                if (event.key === "Escape" && modal?.classList.contains("open")) closeRadioMode();
            });
            
            function playPopTone(freq = 520) {
                if (!musicPlaying || !audioCtx) return;
                const now = audioCtx.currentTime;
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(freq, now);
                osc.frequency.exponentialRampToValueAtTime(freq * 1.4, now + 0.09);
                gain.gain.setValueAtTime(0.03, now);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start(now);
                osc.stop(now + 0.12);
            }
            
            
            
            function installRadioConsent(askConsent) {
                const doubleTapMs = 2500;
                let radioStartedAt = 0;
                const favoriteTapAt = {};
                
                const originalToggleMusic = toggleMusic;
                toggleMusic = function () {
                    const event = window.event;
                    const byUser = !!(event && event.isTrusted);
                    if (!musicPlaying) {
                        radioStartedAt = performance.now();
                        return originalToggleMusic.apply(this, arguments);
                    }
                    if (byUser && performance.now() - radioStartedAt < doubleTapMs) {
                        askConsent("Stop the radio?", "You tapped twice in a row. Stop the live radio?",
                            () => originalToggleMusic(), { danger: true, okLabel: "Stop radio" });
                            return;
                        }
                        return originalToggleMusic.apply(this, arguments);
                    };
                    
                    const originalToggleFavorite = toggleFavoriteRadio;
                    toggleFavoriteRadio = function (station, event) {
                        if (!station || !station.url) return originalToggleFavorite.apply(this, arguments);
                        const removing = isStationFavorite(station.url);
                        const recent = performance.now() - (favoriteTapAt[station.url] || -1e9) < doubleTapMs;
                        if (removing && recent) {
                            if (event && event.stopPropagation) event.stopPropagation();
                            askConsent("Remove from favorites?", `"${station.name}" was just starred. Remove it from your favorite stations?`,
                                () => {
                                    favoriteTapAt[station.url] = performance.now();
                                    originalToggleFavorite(station, null);
                                }, { danger: true, okLabel: "Remove" });
                                return;
                            }
                            favoriteTapAt[station.url] = performance.now();
                            return originalToggleFavorite.apply(this, arguments);
                        };
                    }
                    
                    /* ---------- Native media notification bridge ---------- */
                    let lastNativeRadioKey = "";
                    
                    function pushRadioStateToNative() {
                        const bridge = window.AndroidRadio;
                        if (!bridge || typeof bridge.update !== "function") return;
                        
                        const station = radioStations[currentStationIdx];
                        const playing = musicPlaying && !radioIsPaused;
                        const title = usingSynthFallback ? "Offline chill synth" : (station ? station.name : "ARTcher Radio");
                        const subtitle = usingSynthFallback
                        ? "Offline"
                        : station
                        ? [station.category === "filipino" ? "Filipino" :
                            station.category === "english" ? "English" :
                            station.category === "lofi" ? "Lo-Fi" : "Saved station", station.country]
                            .filter(Boolean).join(" · ")
                            : "";
                            
                            const key = [title, subtitle, playing].join("|");
                            if (key === lastNativeRadioKey) return;
                            lastNativeRadioKey = key;
                            
                            try {
                                bridge.update(title, subtitle, playing);
                            } catch (error) {
                                logAppDiagnostic("warn", "Native radio bridge failed", error);
                            }
                        }
                        
                        // Called by the Android notification buttons / headset buttons
                        window.onNativeRadioCommand = function (command) {
                            switch (command) {
                                case "play":
                                if (!musicPlaying || radioIsPaused) toggleMusic();
                                break;
                                case "pause":
                                case "stop":
                                if (musicPlaying) toggleMusic();
                                break;
                                case "next":
                                nextRadioStation();
                                break;
                                case "prev":
                                prevRadioStation();
                                break;
                            }
                        };
                        
                        window.getRadioState = function () {
    if (usingSynthFallback) {
        return { id: "synth", name: "Offline chill synth", playing: musicPlaying && !radioIsPaused };
    }
    const station = radioStations[currentStationIdx];
    if (!station) return { id: "", name: "", playing: false };
    return {
        id: station.url,
        name: station.name,
        playing: musicPlaying && !radioIsPaused
    };
};

window.setRadioState = function (state) {
    if (!state || typeof state !== "object") return false;

    // Host stopped the radio.
    if (state.playing === false) {
        if (musicPlaying) toggleMusic();
        return true;
    }

    // Only https stream URLs are accepted (same rule as every other station).
    const url = normalizeRadioUrl(state.id);
    if (!url) return false;

    let index = radioStations.findIndex(station => station.url === url);
    if (index < 0) {
        // Guest does not have this station yet: add it to the local list.
        radioStations.push({
            name: String(state.name || "Host station").trim().slice(0, 100),
            url,
            country: "",
            category: "all",
            language: ""
        });
        index = radioStations.length - 1;
        persistRadioDirectory();
    }

    // Already listening to this exact station: do nothing (avoids restarting the stream).
    if (musicPlaying && !radioIsPaused && !usingSynthFallback && currentStationIdx === index) return true;

    selectRadioStation(index);
    return true;
};
