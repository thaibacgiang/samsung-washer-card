/*
 * samsung-washer-card.js  v1.0.0 (bản vá: tự Việt hóa giá trị sensor tiếng Anh)
 * Custom Lovelace card: máy giặt Samsung (ESPHome UART) với màn hình LCD, núm xoay, lồng giặt hoạt hình theo giai đoạn.
 * Chỉ đọc trạng thái, không cần thư viện ngoài (không Lit, không CDN).
 *
 * Tác giả: doanlong1412 (https://github.com/doanlong1412)
 * Mời mình ly cà phê: https://www.paypal.com/paypalme/doanlong1412
 *
 * Cài đặt:
 *   HACS: Custom repositories > https://github.com/doanlong1412/samsung-washer-card > Dashboard > Download
 *   Thủ công:
 *   1. Copy vào /config/www/community/samsung-washer-card/samsung-washer-card.js
 *   2. Settings > Dashboards > ⋮ > Resources > Add: /local/community/samsung-washer-card/samsung-washer-card.js?v=1  (JavaScript module)
 *   3. Dùng cấu hình trong samsung-washer-example.yaml
 *
 * Ảnh nền room.webp và ảnh mâm lồng drum.webp (tùy chọn): card tìm trong cùng thư mục với file JS này. Thiếu ảnh thì card tự vẽ nền bằng CSS và mâm lồng đục lỗ bằng SVG.
 */
const CARD_VERSION = "1.0.0";
const AUTHOR = "thaibacgiang";
const GITHUB_URL = "https://github.com/thaibacgiang/samsung-washer-card";
const PAYPAL_URL = "https://www.paypal.com/paypalme/thaibacgiang";
const ASSET_DIR = (() => {
  const fallback = "/local/community/samsung-washer-card/";
  try {
    let src = (document.currentScript && document.currentScript.src) || "";
    if (!src) src = ((new Error().stack || "").match(/[a-z][a-z0-9+.-]*:\/\/[^\s)]+?\.js/i) || [""])[0]; // script dạng module: lấy từ stack
    src = src.split("?")[0].split("#")[0];
    if (/samsung-washer-card[^/]*\.js$/.test(src)) return src.replace(/[^/]*$/, "");
  } catch (_) {
    /* bỏ qua */
  }
  return fallback;
})();
const CARD_TAG = "samsung-washer-card";
const EDITOR_TAG = "samsung-washer-card-editor";
const STORAGE_PREFIX = "samsung-washer-card:";

const NO_VALUE = "--";
const STALE_MS = 4 * 60 * 60 * 1000; // dữ liệu tổng thời gian cũ hơn 4h coi như hết hạn
const FRESH_MS = 3 * 60 * 1000; // cycle_status đổi trong 3 phút = chu trình vừa bắt đầu
const PERSIST_MS = 5 * 60 * 1000;
const HOLD_MS = 500;
const DOUBLE_TAP_MS = 250;
const RING_R = 90;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_R;
const MOTOR_CIRCUMFERENCE = 2 * Math.PI * 76; // vòng mảnh đo tốc độ động cơ (r=76 trong viewBox 200)

const ENTITY_ID_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const REQUIRED_KEYS = ["cycle_status"]; // + ít nhất một trong displayed_time / remaining_time
const ENTITY_KEYS = [
  "cycle_status",
  "displayed_time",
  "remaining_time",
  "program_indicator",
  "rinse_selection",
  "spin_selection",
  "temperature_selection",
  "door_lock_indicator",
  "uart_link_active",
  "child_lock_entity",
  "phase",
  "motor_speed",
  "door_unlock_wait",
  "bubble_soak",
  "easy_iron",
  "option_selection",
  "panel_on",
];

// Các vùng bấm được. "card" dùng key không tiền tố (tap_action...), vùng khác dùng "<zone>_tap_action"...
const ZONES = ["card", "settings", "program", "door", "child_lock", "rinse", "spin", "temp", "pause", "stop", "start"];
const GESTURES = ["tap", "hold", "double_tap"];
const ZONE_DEFAULT_ENTITY = {
  card: "cycle_status",
  settings: "displayed_time",
  program: "program_indicator",
  door: "door_lock_indicator",
  child_lock: "child_lock_entity",
};

/* ------------------------------ Trạng thái ------------------------------ */

const DEFAULT_STATUS_MAP = {
  running: { label: "Washing", kind: "running" },
  paused: { label: "Paused", kind: "paused" },
  pause: { label: "Paused", kind: "paused" },
  finished: { label: "Finished", kind: "finished" },
  end: { label: "Finished", kind: "finished" },
  done: { label: "Finished", kind: "finished" },
  idle: { label: "Idle", kind: "idle" },
  off: { label: "Off", kind: "off" },
  standby: { label: "Idle", kind: "idle" },
  error: { label: "Error", kind: "error" },
  fault: { label: "Error", kind: "error" },
  // Giá trị tiếng Anh thường gặp (Xiaomi/Mijia, Samsung...): có nhãn -> card dịch sang ngôn ngữ đang chọn
  busy: { label: "Washing", kind: "running" },
  working: { label: "Washing", kind: "running" },
  washing: { label: "Washing", kind: "running" },
  wash: { label: "Washing", kind: "running" },
  rinsing: { label: "Washing", kind: "running" },
  rinse: { label: "Washing", kind: "running" },
  spinning: { label: "Washing", kind: "running" },
  spin: { label: "Washing", kind: "running" },
  dehydrating: { label: "Washing", kind: "running" },
  drying: { label: "Washing", kind: "running" },
  "in progress": { label: "Washing", kind: "running" },
  "in operation": { label: "Washing", kind: "running" },
  operating: { label: "Washing", kind: "running" },
  hold: { label: "Paused", kind: "paused" },
  stopped: { label: "Paused", kind: "paused" },
  finish: { label: "Finished", kind: "finished" },
  complete: { label: "Finished", kind: "finished" },
  completed: { label: "Finished", kind: "finished" },
  ready: { label: "Idle", kind: "idle" },
  waiting: { label: "Idle", kind: "idle" },
  delay: { label: "Idle", kind: "idle" },
  "delay wash": { label: "Idle", kind: "idle" },
  "not running": { label: "Idle", kind: "idle" },
  "power off": { label: "Off", kind: "off" },
  fail: { label: "Error", kind: "error" },
  failure: { label: "Error", kind: "error" },
  "not run": { label: "Idle", kind: "idle" },
  "washing completed": { label: "Finished", kind: "finished" },
  "wash completed": { label: "Finished", kind: "finished" },
  weighing: { label: "Washing", kind: "running" },
  // Tiếng Việt (đoán): hiện nguyên văn chữ của sensor, chỉ gán kind
  "dang chay": { kind: "running" },
  "dang giat": { kind: "running" },
  "dang xa": { kind: "running" },
  "dang vat": { kind: "running" },
  "dang hoat dong": { kind: "running" },
  "tam dung": { kind: "paused" },
  "hoan tat": { kind: "finished" },
  "hoan thanh": { kind: "finished" },
  "ket thuc": { kind: "finished" },
  xong: { kind: "finished" },
  cho: { kind: "idle" },
  "dang cho": { kind: "idle" },
  "san sang": { kind: "idle" },
  nghi: { kind: "idle" },
  tat: { kind: "off" },
  "khong ro": { kind: "unknown" },
  "khong hoat dong": { kind: "idle" },
  loi: { kind: "error" },
  "su co": { kind: "error" },
};

const KIND_STYLE = {
  running: { icon: "mdi:check-circle", color: "var(--success-color)" },
  paused: { icon: "mdi:pause-circle", color: "var(--warning-color)" },
  finished: { icon: "mdi:check-circle", color: "var(--success-color)" },
  idle: { icon: "mdi:power-sleep", color: "var(--secondary-text-color)" },
  off: { icon: "mdi:power", color: "var(--secondary-text-color)" },
  error: { icon: "mdi:alert-circle", color: "var(--error-color)" },
  unknown: { icon: "mdi:help-circle-outline", color: "var(--secondary-text-color)" },
  unavailable: { icon: "mdi:help-circle-outline", color: "var(--secondary-text-color)" },
};

const ACTIVE_KINDS = new Set(["running", "paused"]);
const ENDED_KINDS = new Set(["idle", "finished", "error", "off"]);

// Giá trị sensor cửa (binary_sensor on/off hoặc sensor chữ Anh/Việt)
const DOOR_LOCKED = new Set(["on", "locked", "lock", "true", "1", "da khoa", "khoa"]);
const DOOR_CLOSED = new Set(["closed", "close", "shut", "da dong", "dong"]);
const DOOR_OPEN = new Set(["open", "opened", "dang mo", "mo"]);
const isUnavailable = (st) => !st || st.state === "unavailable" || st.state === "unknown";
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Hạ chữ thường, bỏ dấu tiếng Việt (đ -> d): "Đang giặt" -> "dang giat". */
function foldText(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .trim()
    .toLowerCase();
}

/** Như foldText nhưng coi _ và - là khoảng trắng: "In_Progress" -> "in progress". Dùng để tra bảng ánh xạ. */
const foldKey = (s) => foldText(s).replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();

function normalizeMap(map) {
  const out = {};
  if (map && typeof map === "object") {
    for (const [k, v] of Object.entries(map)) out[foldKey(k)] = v;
  }
  return out;
}

/** raw state -> { label, kind, icon?, color? }. Giá trị lạ hiện nguyên văn, kind "unknown". */
function resolveStatus(raw, userMap = {}) {
  const key = foldKey(raw);
  const base = DEFAULT_STATUS_MAP[key];
  const custom = userMap[key];
  if (custom === undefined) return { kind: "unknown", label: String(raw), ...base };
  const obj = typeof custom === "string" ? { label: custom } : { ...custom };
  return { kind: "unknown", label: String(raw), ...base, ...obj };
}

/* ------------------------------ Giai đoạn (sensor giai_doan) ------------------------------ */

const PHASE_ID = {
  // Tiếng Anh
  filling: "fill", fill: "fill", "water in": "fill", "water intake": "fill",
  washing: "wash", wash: "wash", "main wash": "wash", prewash: "wash", "pre wash": "wash",
  draining: "drain", drain: "drain",
  rinsing: "rinse", rinse: "rinse",
  spinning: "spin_final", spin: "spin", "mid spin": "spin",
  "final spin": "spin_final", dehydrating: "spin_final", dehydration: "spin_final",
  tumbling: "tumble", tumble: "tumble", "anti crease": "tumble",
  "unlocking": "unlock", "waiting to unlock": "unlock",
  // Tiếng Việt
  "nap nuoc": "fill",
  "dang giat": "wash",
  "xa nuoc": "drain",
  "dang xa": "rinse",
  "vat giua chu trinh": "spin",
  "vat cuoi": "spin_final",
  "dao cuoi": "tumble",
  "cho mo khoa cua": "unlock",
};
// Giai đoạn chưa có id riêng (hiện như "generic") nhưng cần nhãn tiếng Việt
const PHASE_LABEL_VI = { weighing: "Đang cân tải", "load sensing": "Đang cân tải", detecting: "Đang cân tải", soaking: "Đang ngâm", heating: "Đang gia nhiệt" };
const PHASE_ICON = {
  fill: "mdi:water-plus-outline",
  wash: "mdi:washing-machine",
  drain: "mdi:water-minus-outline",
  rinse: "mdi:water-sync",
  spin: "mdi:autorenew",
  spin_final: "mdi:tornado",
  tumble: "mdi:rotate-3d-variant",
  unlock: "mdi:lock-clock",
  generic: "mdi:washing-machine",
};
// Khi máy không chạy, sensor giai_doan lặp lại trạng thái chu trình: không phải giai đoạn thật
const PHASE_ECHO = new Set(["khong ro", "tat", "tam dung", "hoan tat", "not run", "washing completed", "wash completed", "idle", "off", "pause", "paused", "finish", "finished", "unknown", "standby", "ready", "none"]);
const isPhaseEcho = (raw) => PHASE_ECHO.has(foldKey(raw));

/** raw -> { id, label, icon }. Giá trị lạ -> id "generic", nhãn nguyên văn. phase_map đổi nhãn/icon. */
function resolvePhase(raw, userMap = {}) {
  const key = foldKey(raw);
  const id = PHASE_ID[key] ?? "generic";
  const base = { id, label: String(raw), icon: PHASE_ICON[id] };
  const custom = userMap[key];
  if (custom === undefined) return base;
  const obj = typeof custom === "string" ? { label: custom } : { ...custom };
  return { ...base, ...obj, id: PHASE_ICON[obj.id] ? obj.id : id };
}

/**
 * Giây cho 1 vòng xoay hiển thị, theo tốc độ LỒNG (rpm): ~45 rpm (giặt) -> 4.5s, ~800 rpm (vắt) -> ~0.5s.
 * Tốc độ lồng = tốc độ động cơ / tỉ số truyền (~20.5 với máy này).
 */
function rotationPeriod(drumRpm) {
  if (!(drumRpm > 0)) return null;
  return clamp(4.5 * Math.pow(45 / drumRpm, 0.75), 0.45, 12);
}

/** "3h" (giờ hẹn 1–24 giờ) -> 3 */
function parseDelayHours(raw) {
  const m = foldText(raw).match(/^(\d+)\s*h$/);
  return m ? Number(m[1]) : null;
}

/* ------------------------------ Ngôn ngữ ------------------------------ */

const I18N = {
  en: {
    online: "Online", offline: "Offline", updated: "Updated", remaining: "remaining", delay: "delayed start", min: "min",
    doorLocked: "Door Locked", doorUnlocked: "Door Unlocked", doorWaiting: "Waiting to unlock", doorClosed: "Door Closed", doorOpen: "Door Open",
    childLock: "Child Lock", on: "On", off: "Off", soak: "Bubble soak", iron: "Easy iron",
    notFound: "Entity not found", rinseUnit: ["Time", "Times"], rinse: "Rinses left", spin: "Spin speed", temp: "Temperature",
    pause: "Pause", stop: "Stop", start: "Start / Resume", motor: "Motor speed",
    steps: ["Wash", "Rinse", "Spin", "Done"], doneAt: (x) => `Done at ${x}`,
    kinds: { running: "Running", paused: "Paused", finished: "Finished", idle: "Idle", off: "Off", error: "Error", unknown: "Unknown", unavailable: "Unknown" },
    phases: { fill: "Filling", wash: "Washing", drain: "Draining", rinse: "Rinsing", spin: "Spinning", spin_final: "Final spin", tumble: "Tumbling", unlock: "Waiting to unlock", generic: "Running" },
  },
  vi: {
    online: "Trực tuyến", offline: "Mất kết nối", updated: "Cập nhật", remaining: "còn lại", delay: "hẹn giờ", min: "phút",
    doorLocked: "Cửa đã khóa", doorUnlocked: "Cửa đã mở khóa", doorWaiting: "Chờ mở khóa", doorClosed: "Cửa đã đóng", doorOpen: "Cửa đang mở",
    childLock: "Khóa trẻ em", on: "Bật", off: "Tắt", soak: "Ngâm bong bóng", iron: "Dễ ủi",
    notFound: "Không tìm thấy entity", rinseUnit: ["lần", "lần"], rinse: "Số lần xả còn lại", spin: "Tốc độ vắt", temp: "Nhiệt độ",
    pause: "Tạm dừng", stop: "Dừng", start: "Bắt đầu / Tiếp tục", motor: "Tốc độ động cơ",
    steps: ["Giặt", "Xả", "Vắt", "Xong"], doneAt: (x) => `Xong lúc ${x}`,
    kinds: { running: "Đang chạy", paused: "Tạm dừng", finished: "Hoàn tất", idle: "Chờ", off: "Tắt", error: "Lỗi", unknown: "Không rõ", unavailable: "Không rõ" },
    phases: { fill: "Nạp nước", wash: "Đang giặt", drain: "Xả nước", rinse: "Đang xả", spin: "Vắt giữa chu trình", spin_final: "Vắt cuối", tumble: "Đảo cuối", unlock: "Chờ mở khóa cửa", generic: "Đang chạy" },
  },
};

function pickLang(config, hass) {
  if (config.language === "vi" || config.language === "en") return config.language;
  const code = String(hass?.locale?.language || hass?.language || "en").toLowerCase();
  return code.startsWith("vi") ? "vi" : "en";
}

/* ------------------------------ Định dạng ------------------------------ */

/** "0:37" -> 37, "1:05" -> 65, "36" / "36 min" -> 36, còn lại -> null */
function parseMinutes(raw) {
  const s = foldText(raw);
  let m = s.match(/^(\d+):(\d{2})(?::\d{2})?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:min|mins|phut|p)?$/);
  return m ? Math.round(Number(m[1].replace(",", "."))) : null;
}

function formatRemaining(min) {
  if (min == null) return { value: NO_VALUE, unit: "min" };
  if (min >= 60) return { value: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`, unit: "h" };
  return { value: String(min), unit: "min" };
}

const isNoIndicator = (raw) => /^(no indicator|none|off|no spin|no heat|khong co|khong chi bao|khong ro)\b/.test(foldKey(raw));

function formatNumeric(raw, render) {
  const s = String(raw ?? "").trim();
  if (!s || isNoIndicator(s)) return NO_VALUE;
  return /^\d+(?:\.\d+)?$/.test(s) ? render(Number(s)) : s;
}
/** so_lan_xa = số lần xả CÒN LẠI (0–5): "0" là giá trị hợp lệ. */
const formatRinse = (raw, unit = ["Time", "Times"]) => formatNumeric(raw, (n) => `${n} ${n === 1 ? unit[0] : unit[1]}`);
/** "0" = không có chỉ báo; "Không vắt" giữ nguyên chữ của sensor. */
const formatSpin = (raw) => {
  const m = foldText(raw).match(/^(\d+)\s*(?:rpm|r\/min|vong\/phut)?$/);
  if (m) return Number(m[1]) === 0 ? NO_VALUE : `${Number(m[1])} rpm`;
  return formatNumeric(raw, (n) => `${n} rpm`);
};
const TEMP_WORDS = { cold: "Lạnh", warm: "Ấm", hot: "Nóng" };
/** "0" -> "--"; "Đèn 40 và 60 °C" -> "40/60 °C"; "40°C" -> "40 °C"; "Cold" -> "Lạnh". */
function formatTemp(raw) {
  const s = foldText(raw);
  const both = s.match(/^den\s+(\d+)\s+va\s+(\d+)/);
  if (both) return `${both[1]}/${both[2]} °C`;
  if (/^0+$/.test(s)) return NO_VALUE;
  const deg = s.match(/^(\d+)\s*(?:°|o)?\s*c?$/);
  if (deg) return `${Number(deg[1])} °C`;
  if (/^(cold|tap|cold water|water)\b/.test(s)) return TEMP_WORDS.cold;
  if (/^(warm|lukewarm)\b/.test(s)) return TEMP_WORDS.warm;
  if (/^hot\b/.test(s)) return TEMP_WORDS.hot;
  return formatNumeric(raw, (n) => `${n} °C`);
}

/** "800 rpm" -> ["800","rpm"], "--" -> ["--",""] (để hiện trong bong bóng tròn) */
function splitValue(text) {
  const m = String(text).match(/^(\S+)\s+(.+)$/);
  return m ? [m[1], m[2]] : [String(text), ""];
}

/** Giờ "Updated" theo locale + múi giờ + định dạng 12/24h của người dùng HA. */
function formatClock(date, hass) {
  const loc = hass?.locale;
  const opts = { hour: "2-digit", minute: "2-digit" };
  if (loc?.time_zone === "server" && hass?.config?.time_zone) opts.timeZone = hass.config.time_zone;
  if (loc?.time_format === "12") opts.hour12 = true;
  else if (loc?.time_format === "24") opts.hour12 = false;
  try {
    return date.toLocaleTimeString(loc?.language, opts);
  } catch (_) {
    return date.toLocaleTimeString();
  }
}

function accentCss(v) {
  if (Array.isArray(v) && v.length === 3) return `rgb(${v.join(",")})`;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function cssUrl(v) {
  return `url("${String(v).replace(/["\\\n\r]/g, (ch) => encodeURIComponent(ch))}")`;
}

/* ------------------------------ Cấu hình ------------------------------ */

function validateConfig(config) {
  if (!config || typeof config !== "object") throw new Error("Invalid configuration");
  for (const key of REQUIRED_KEYS) {
    if (typeof config[key] !== "string" || !config[key]) {
      throw new Error(`Missing required option "${key}" (entity id, e.g. sensor.xxx_${key})`);
    }
  }
  if (!config.displayed_time && !config.remaining_time) {
    throw new Error('Missing required option: "remaining_time" or "displayed_time" (entity id)');
  }
  for (const key of ENTITY_KEYS) {
    if (config[key] && !ENTITY_ID_RE.test(config[key])) {
      throw new Error(`Option "${key}" is not a valid entity id: ${config[key]}`);
    }
  }
  if (config.default_total_minutes !== undefined && !(Number(config.default_total_minutes) > 0)) {
    throw new Error('"default_total_minutes" must be a number greater than 0');
  }
}

const STUB_ENTITIES = {
  vi: {
    cycle_status: ["sensor", "trang_thai_giat"],
    displayed_time: ["sensor", "thoi_gian_hien_thi"],
    remaining_time: ["sensor", "thoi_gian_con_lai"],
    program_indicator: ["sensor", "chuong_trinh"],
    rinse_selection: ["sensor", "so_lan_xa"],
    spin_selection: ["sensor", "toc_do_vat"],
    temperature_selection: ["sensor", "nhiet_do"],
    door_lock_indicator: ["binary_sensor", "khoa_cua"],
    uart_link_active: ["binary_sensor", "ket_noi_uart"],
    phase: ["sensor", "giai_doan"],
    motor_speed: ["sensor", "toc_do_dong_co"],
    door_unlock_wait: ["binary_sensor", "dang_cho_mo_khoa"],
    bubble_soak: ["binary_sensor", "ngam_bong_bong"],
    easy_iron: ["binary_sensor", "de_ui"],
    option_selection: ["sensor", "tuy_chon"],
    panel_on: ["binary_sensor", "bang_dieu_khien_bat"],
  },
  en: {
    cycle_status: ["sensor", "cycle_status"],
    displayed_time: ["sensor", "displayed_time"],
    program_indicator: ["sensor", "program_indicator"],
    rinse_selection: ["sensor", "rinse_selection"],
    spin_selection: ["sensor", "spin_selection"],
    temperature_selection: ["sensor", "temperature_selection"],
    door_lock_indicator: ["binary_sensor", "door_lock_indicator"],
    uart_link_active: ["binary_sensor", "uart_link_active"],
  },
};

function buildStubConfig(hass) {
  const ids = Object.keys(hass?.states ?? {});
  let lang = "vi";
  let base = "may_giat_samsung";
  for (const l of ["vi", "en"]) {
    const [domain, suffix] = STUB_ENTITIES[l].cycle_status;
    const re = new RegExp(`^${domain}\\.(.+)_${suffix}$`);
    const hit = ids.find((id) => re.test(id) && id.includes("samsung")) || ids.find((id) => re.test(id));
    if (hit) {
      lang = l;
      base = hit.match(re)[1];
      break;
    }
  }
  const cfg = { type: `custom:${CARD_TAG}` };
  for (const [key, [domain, suffix]] of Object.entries(STUB_ENTITIES[lang])) {
    const id = `${domain}.${base}_${suffix}`;
    if (key === "cycle_status" || key === "displayed_time" || !hass || id in hass.states) cfg[key] = id;
  }
  return cfg;
}

/* ------------------------- Tổng thời gian chu trình ------------------------- */

function safeStorage() {
  try {
    return window.localStorage;
  } catch (_) {
    return null;
  }
}

/** Điểm chuyển giai đoạn Giặt→Xả và Xả→Vắt (tỉ lệ 0..1 của cả chu trình), học từ chu trình trước. */
function loadCuts(key) {
  try {
    const a = JSON.parse(safeStorage()?.getItem(key) ?? "null");
    if (Array.isArray(a) && a.length === 2 && a[0] > 0.05 && a[1] > a[0] + 0.05 && a[1] < 0.95) return a;
  } catch (_) {
    /* bỏ qua */
  }
  return [0.45, 0.75];
}

/**
 * Tổng thời gian = giá trị "còn lại" lớn nhất của chu trình hiện tại.
 * Lưu {total, kind, seen} vào storage theo entity. Mọi truy cập storage đều try/catch.
 */
class CycleTracker {
  constructor(key, defaultTotal, storage) {
    this._key = key;
    this._default = defaultTotal;
    this._storage = storage;
    this._s = this._load();
    this._written = { ...this._s };
  }

  get total() {
    return this._s.total || this._default;
  }

  /** sinceChangeMs: từ lúc cycle_status đổi state tới giờ (Infinity/NaN nếu không rõ). */
  update(kind, remaining, sinceChangeMs, now = Date.now()) {
    const s = this._s;
    if (ACTIVE_KINDS.has(kind) && remaining != null) {
      if (ENDED_KINDS.has(s.kind)) {
        const fresh = Number.isFinite(sinceChangeMs) && sinceChangeMs <= FRESH_MS;
        s.total = fresh ? remaining : Math.max(this._default, remaining);
      } else if (!s.total || now - s.seen > STALE_MS) {
        s.total = Math.max(this._default, remaining);
      } else {
        s.total = Math.max(s.total, remaining);
      }
      s.kind = kind;
    } else if (ENDED_KINDS.has(kind)) {
      s.kind = kind;
    } // kind "unknown": giữ nguyên, không reset
    s.seen = now;
    this._persist(now);
    return this.total;
  }

  _load() {
    const empty = { total: 0, kind: null, seen: 0 };
    try {
      const o = JSON.parse(this._storage?.getItem(this._key) ?? "null");
      if (o && Number.isFinite(o.total) && Number.isFinite(o.seen)) return { total: o.total, kind: o.kind ?? null, seen: o.seen };
    } catch (_) {
      /* bỏ qua */
    }
    return empty;
  }

  _persist(now) {
    const s = this._s;
    const w = this._written;
    if (w.total === s.total && w.kind === s.kind && now - w.seen < PERSIST_MS) return;
    try {
      this._storage?.setItem(this._key, JSON.stringify(s));
      this._written = { ...s };
    } catch (_) {
      /* storage đầy/bị chặn: bỏ qua */
    }
  }
}

/* ------------------------------ LCD: LED 7 đoạn, núm, hiệu ứng ------------------------------ */

const STEP_KEYS = ["wash", "rinse", "spin", "done"];
// Giai đoạn -> bước trên dải Giặt/Xả/Vắt/Xong. null = giữ bước hiện tại (nạp/xả nước thuộc bước nào cũng được).
// "Vắt giữa chu trình" nằm trong bước Xả; chỉ "Vắt cuối" mới sang bước Vắt.
const STAGE_OF = { wash: 0, rinse: 1, spin: 1, spin_final: 2, tumble: 3, unlock: 3, fill: null, drain: null, generic: null };

const SEG_PATHS = (() => {
  const h = (x1, x2, y) => `${x1},${y} ${x1 + 0.9},${y - 0.9} ${x2 - 0.9},${y - 0.9} ${x2},${y} ${x2 - 0.9},${y + 0.9} ${x1 + 0.9},${y + 0.9}`;
  const v = (x, y1, y2) => `${x},${y1} ${x + 0.9},${y1 + 0.9} ${x + 0.9},${y2 - 0.9} ${x},${y2} ${x - 0.9},${y2 - 0.9} ${x - 0.9},${y1 + 0.9}`;
  return { a: h(1.3, 8.7, 1), b: v(9, 1.3, 8.7), c: v(9, 9.3, 16.7), d: h(1.3, 8.7, 17), e: v(1, 9.3, 16.7), f: v(1, 1.3, 8.7), g: h(1.3, 8.7, 9) };
})();
const SEG_DIGIT = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];

const SEG7_SVG = (() => {
  const digit = (x, i) =>
    `<g transform="translate(${x} 0)" data-digit="${i}">${Object.entries(SEG_PATHS).map(([k, pts]) => `<polygon class="sg" data-seg="${k}" points="${pts}"/>`).join("")}</g>`;
  return `<svg viewBox="0 0 40 18" aria-hidden="true">${digit(0, 0)}<circle class="seg-colon" cx="14" cy="6" r="1.1"/><circle class="seg-colon" cx="14" cy="12" r="1.1"/>${digit(18, 1)}${digit(30, 2)}</svg>`;
})();

// 14 chương trình trên núm Samsung (đúng thứ tự và góc thực tế của máy). `re` so với tên chương trình đã bỏ dấu.
// Tên chương trình tiếng Anh -> tiếng Việt (chỉ dùng khi ngôn ngữ card là vi và program_map không có mục tương ứng)
const PROGRAM_VI = {
  "quick": "Giặt nhanh", "quick wash": "Giặt nhanh", "quick 15": "Giặt nhanh", "express": "Giặt nhanh", "super quick": "Giặt nhanh", "rapid": "Giặt nhanh",
  "daily": "Giặt hàng ngày", "daily wash": "Giặt hàng ngày", "standard": "Giặt hàng ngày", "normal": "Giặt hàng ngày", "mixed": "Giặt hàng ngày", "everyday": "Giặt hàng ngày",
  "sports": "Đồ thể thao", "sportswear": "Đồ thể thao", "sport": "Đồ thể thao",
  "dark": "Đồ tối màu", "dark wash": "Đồ tối màu", "dark clothes": "Đồ tối màu",
  "wool": "Giặt len", "woolen": "Giặt len",
  "baby": "Đồ trẻ em", "baby care": "Đồ trẻ em", "kids": "Đồ trẻ em",
  "bedding": "Chăn ga", "duvet": "Chăn ga", "blanket": "Chăn ga",
  "cotton": "Cotton", "cottons": "Cotton",
  "eco cotton": "Cotton tiết kiệm", "eco": "Cotton tiết kiệm", "ecotton": "Cotton tiết kiệm", "eco 40 60": "Cotton tiết kiệm",
  "synthetic": "Sợi tổng hợp", "synthetics": "Sợi tổng hợp",
  "delicate": "Giặt đồ mỏng", "delicates": "Giặt đồ mỏng", "silk": "Giặt đồ mỏng",
  "rinse spin": "Xả + Vắt", "rinse + spin": "Xả + Vắt",
  "spin": "Vắt", "spin only": "Vắt",
  "drum clean": "Vệ sinh lồng giặt", "tub clean": "Vệ sinh lồng giặt", "drum cleaning": "Vệ sinh lồng giặt", "self clean": "Vệ sinh lồng giặt",
};
const KNOB_PROGRAMS = [
  { id: "quick", angle: -13, re: /nhanh|quick|\b15\b/ },
  { id: "daily", angle: -36, re: /hang ngay|daily/ },
  { id: "sports", angle: -60, re: /the thao|sport/ },
  { id: "dark", angle: -81, re: /toi mau|dark/ },
  { id: "wool", angle: -98, re: /\blen\b|wool/ },
  { id: "baby", angle: -117, re: /tre em|baby/ },
  { id: "bedding", angle: -139, re: /\bchan\b|\bga\b|bedding/ },
  { id: "cotton", angle: 9, re: /^(?!.*(tiet kiem|e cotton|ecotton)).*(co tong|cotton)/ },
  { id: "ecotton", angle: 33, re: /tiet kiem|e cotton|ecotton/ },
  { id: "synth", angle: 57, re: /soi tong hop|synthetic/ },
  { id: "delicate", angle: 76, re: /mong|delicate/ },
  { id: "rinsespin", angle: 95, re: /xa.*vat|rinse.*spin/ },
  { id: "spin", angle: 114, re: /^(vat|spin)$/ },
  { id: "drum", angle: 138, re: /long giat|drum clean|lam sach/ },
];
const DEFAULT_KNOB = 1; // vừa bật máy: sáng ở "Giặt hàng ngày"
/** Tên chương trình (có thể là mã hay nhãn tiếng Việt/Anh) -> chỉ số trên núm, -1 nếu không nhận ra. */
const knobIndex = (...names) => {
  for (const n of names) {
    const t = foldText(n).replace(/[_\-+,.]+/g, " ").replace(/\s+/g, " ").trim();
    if (!t) continue;
    // "xa + vat" bị bỏ dấu + nên khớp lại theo dạng đã chuẩn hóa
    const k = KNOB_PROGRAMS.findIndex((x) => x.re.test(t));
    if (k >= 0) return k;
  }
  return -1;
};
const KNOB_TRACK = (() => {
  const pt = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${(50 + 44 * Math.sin(a)).toFixed(2)} ${(50 - 44 * Math.cos(a)).toFixed(2)}`;
  };
  return `<path class="ktrack" d="M${pt(KNOB_PROGRAMS[6].angle)} A44 44 0 1 1 ${pt(KNOB_PROGRAMS[13].angle)}"/>`;
})();
const KNOB_LEDS = KNOB_PROGRAMS.map(({ angle }, i) => {
  const a = (angle * Math.PI) / 180;
  return `<circle class="kled" data-k="${i}" cx="${(50 + 44 * Math.sin(a)).toFixed(1)}" cy="${(50 - 44 * Math.cos(a)).toFixed(1)}" r="3"/>`;
}).join("");

const STEPS_HTML = STEP_KEYS.map(
  (k, i) =>
    `${i ? `<i class="ln" data-ref="ln_${i - 1}"><u class="lf" data-ref="lf_${i - 1}"></u><u class="ld" data-ref="ld_${i - 1}"></u></i>` : ""}<span class="st" data-ref="st_${k}" data-s="off"><i class="led"></i><em data-ref="stl_${k}"></em></span>`
).join("");

const rnd = (seed) => {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
};
const bubbleMarkup = (n, [lo, hi], seed) => {
  const r = rnd(seed);
  return Array.from({ length: n }, () =>
    `<i class="bub" style="--x:${(4 + r() * 88).toFixed(0)}%;--s:${((lo + r() * (hi - lo)) * 0.58).toFixed(2)}cqi;--d:${(r() * 4).toFixed(1)}s;--t:${(3 + r() * 2.5).toFixed(1)}s"></i>`
  ).join("");
};
const DROPS = Array.from({ length: 7 }, (_, i) =>
  `<i class="drp" style="--x:${12 + i * 12}%;--d:${((i * 0.63) % 3).toFixed(1)}s;--t:${(1.6 + (i % 3) * 0.4).toFixed(1)}s"></i>`
).join("");
const FLUNG = Array.from({ length: 26 }, (_, i) => {
  const r = rnd(300 + i);
  return `<i class="fl" style="--a:${((i * 360) / 26 + r() * 8).toFixed(1)}deg;--k:${i};--v:${(0.8 + r() * 0.5).toFixed(2)};--w:${(0.8 + r() * 0.7).toFixed(2)}"><b></b></i>`;
}).join("");
const STEAM = [22, 46, 70].map((x, i) => `<i class="stm" style="--x:${x}%;--d:${(i * 1.3).toFixed(1)}s"></i>`).join("");
const SPARKLES = Array.from({ length: 8 }, (_, i) => {
  const r = rnd(90 + i);
  return `<i class="spk" style="--x:${(14 + r() * 72).toFixed(0)}%;--y:${(14 + r() * 72).toFixed(0)}%;--s:${(2.2 + r() * 2.6).toFixed(1)}cqi;--d:${(r() * 2.4).toFixed(1)}s"></i>`;
}).join("");
// Quần áo vẽ bằng SVG: .gb thân (màu qua --c), .gs vùng tối, .gl nếp gấp/đường may, .gh vùng sáng
const GARMENTS = {
  tee: `<path class="gb" d="M-8 -13 L-3.2 -14.2 Q0 -9.6 3.2 -14.2 L8 -13 L15.5 -7.5 L11.6 -1.2 L8.2 -3.6 L8.2 13 Q0 15 -8.2 13 L-8.2 -3.6 L-11.6 -1.2 L-15.5 -7.5 Z"/>
<path class="gs" d="M2 -9.4 L8 -13 L15.5 -7.5 L11.6 -1.2 L8.2 -3.6 L8.2 13 Q4.6 14.2 2 14.4 Z"/>
<path class="gh" d="M-7.6 -12.2 L-3.6 -13.4 Q-5.2 -8 -6.2 -3 L-8 -3.4 Z"/>
<path class="gl" d="M-3.2 -14.2 Q0 -9.6 3.2 -14.2 M-8.2 -3.6 L-8.2 13 M8.2 -3.6 L8.2 13 M-4 2 Q-2 6.4 -4.6 11.4 M3 4.4 Q5 8.6 3.4 12.4 M-8.6 -5 L-12 -2.4 M8.6 -5 L12 -2.4"/>`,
  pants: `<path class="gb" d="M-8 -14 H8 L10 15 H2.4 L0 -2 L-2.4 15 H-10 Z"/>
<path class="gs" d="M2.4 -14 H8 L10 15 H2.4 L0 -2 Z"/>
<path class="gh" d="M-8 -14 H-3 L-4.4 -9.6 H-8 Z"/>
<path class="gl" d="M-8 -9.8 H8 M0 -9.8 V-2 M-6 -9.4 Q-3.6 -6 -5.4 -3.6 M5 -9.4 Q3 -6 4.6 -3.6 M-6 3 Q-5 8 -6.6 13 M5.4 2 Q6.4 8 5.6 13 M-8.6 13.4 H-2.6 M3 13.4 H9"/>`,
  towel: `<path class="gb" d="M-14 -9 Q0 -12 14 -9 L15 8 Q0 12 -15 8 Z"/>
<path class="gs" d="M3 -10.6 Q9 -11 14 -9 L15 8 Q9 10 3 10.4 Z"/>
<path class="gh" d="M-13.6 -8.6 Q-6 -10.6 0 -10.8 L-1 -6 Q-8 -6 -13.2 -4.6 Z"/>
<path class="gl" d="M-10.4 -10 V9.4 M-8 -10.4 V9.8 M10 -9.8 V8.8 M7.6 -10.4 V9.2 M-14.4 -1.4 Q0 2 14.8 -1 M-13 4 Q0 7 13.4 4.4"/>`,
  sock: `<path class="gb" d="M-4 -13 H4 V1 Q4 5 9 5.6 Q14 6.6 13.6 10.6 Q12.6 14 7 13.6 Q-4 12.6 -4 4 Z"/>
<path class="gs" d="M0.6 -13 H4 V1 Q4 5 9 5.6 Q14 6.6 13.6 10.6 Q12.6 14 7 13.6 Q1 12.6 0.6 8 Z"/>
<path class="gh" d="M-3.2 -12 H-0.8 V3.4 Q-1.8 5.4 -3.2 3.8 Z"/>
<path class="gl" d="M-4 -9.2 H4 M-4 -6.6 H4 M-4 -4 H4 M6.4 7 Q7.4 10 6 12.6"/>`,
};
const CLOTHES = [
  ['towel', 50, 24, -8, 1.25, '#ece3cf'],
  ['pants', 26, 54, 35, 1.15, '#3f6fb0'],
  ['tee', 75, 46, -30, 1.2, '#e8607a'],
  ['tee', 50, 72, 8, 1.3, '#5aa9e6'],
  ['pants', 73, 75, -22, 0.95, '#6f7f95'],
]
  .map(([type, x, y, rot, sc, color], i) =>
    `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})"><g class="cl c${(i % 3) + 1}" style="--c:${color}">${GARMENTS[type]}</g></g>`
  )
  .join("");

// Vòi nước nạp: nhiều tia cong tỏa ra như vòi thật. .jb thân nước, .jf dòng chảy (nét đứt chạy)
const _dr = rnd(21);
// Vòi nạp nước: từng giọt hình giọt nước, hình thành ở miệng vòi rồi rơi nhanh dần (không có vệt/tia)
const DRIP_DATA = Array.from({ length: 22 }, () => {
  const t = 1.7 + _dr() * 1.6;
  return { x: 40 + _dr() * 20, t, d: -_dr() * t, size: 1.9 + _dr() * 1.5, fall: 46 + _dr() * 8 };
});
const DRIPS = DRIP_DATA.map(
  ({ x, t, d, size, fall }) =>
    `<i class="dr" style="--x:${x.toFixed(1)}%;--t:${t.toFixed(2)}s;--d:${d.toFixed(2)}s;--sz:${size.toFixed(2)}cqi;--fall:${fall.toFixed(0)}cqi"></i>`
).join("");
// Gợn sóng + giọt bắn tung trên mặt nước (nằm trong lớp nước nên đi theo mực nước)
const IMPACT = Array.from({ length: 7 }, (_, i) => {
  const t = 1.5 + _dr() * 1.3;
  const x = (39 + _dr() * 22).toFixed(1);
  const d = (-_dr() * t).toFixed(2);
  return `<i class="rip" style="--x:${x}%;--t:${t.toFixed(2)}s;--d:${d}s"></i><i class="sp" style="--x:${x}%;--dx:${1 + (i % 2)}cqi;--t:${t.toFixed(2)}s;--d:${d}s"></i><i class="sp" style="--x:${x}%;--dx:-${1 + ((i + 1) % 2)}cqi;--t:${t.toFixed(2)}s;--d:${d}s"></i>`;
}).join("");

// Xoáy xả nước: nhiều vòng nét đứt xoay nhanh dần vào tâm + lỗ thoát
const VORTEX = `<svg viewBox="0 0 100 100" aria-hidden="true">
<defs><radialGradient id="swc-hole"><stop offset="0" stop-color="#000" stop-opacity=".85"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
<circle class="vr vr1" cx="50" cy="50" r="46" stroke-dasharray="90 40"/>
<circle class="vr vr2" cx="50" cy="50" r="35" stroke-dasharray="60 40"/>
<circle class="vr vr3" cx="50" cy="50" r="24" stroke-dasharray="40 30"/>
<circle class="vr vr4" cx="50" cy="50" r="13" stroke-dasharray="26 20"/>
<circle cx="50" cy="50" r="17" fill="url(#swc-hole)"/>
</svg>`;
// Mâm lồng đục lỗ (dùng khi không có drum.webp): vòng lỗ so le + 3 gờ nâng quần áo. Quay/lắc theo giai đoạn như ảnh thật.
const DRUM_SVG = (() => {
  const rings = [[8, 6], [16, 12], [24, 18], [32, 24], [40, 30], [47, 36]];
  let holes = "";
  rings.forEach(([r, n], ri) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n + (ri % 2 ? 0.5 / n : 0)) * 2 * Math.PI;
      holes += `<circle cx="${(50 + r * Math.sin(a)).toFixed(2)}" cy="${(50 - r * Math.cos(a)).toFixed(2)}" r="1.2"/>`;
    }
  });
  const lifts = [0, 120, 240].map((a) => `<path d="M50 50 L43.5 2 Q50 -1 56.5 2 Z" fill="url(#swc-lift)" transform="rotate(${a} 50 50)"/>`).join("");
  return `<svg class="drum-img drum-svg" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="swc-lift" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><g fill="#fff" fill-opacity=".22">${holes}</g>${lifts}<circle cx="50" cy="50" r="4.4" fill="#fff" fill-opacity=".12"/></svg>`;
})();
const CLOCK = `<circle cx="50" cy="50" r="40"/>${Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="12" x2="50" y2="${i % 3 ? 16 : 19}" transform="rotate(${i * 30} 50 50)"/>`).join("")}<line class="cf-h" x1="50" y1="50" x2="50" y2="31"/><line class="cf-m" x1="50" y1="50" x2="50" y2="20"/>`;

/* ------------------------------ Template ------------------------------ */

const TEMPLATE = `
<ha-card>
<div class="container">
<div class="root loading" data-ref="root" data-kind="unavailable" data-online="false">
  <div class="bg"></div>
  <div class="scrim"></div>
  <div class="tint"></div>

  <header class="head">
    <div class="head-text">
      <h2 data-ref="name"></h2>
      <div class="sub"><span data-ref="areaWrap"><span data-ref="area"></span> · </span><span data-ref="updLabel"></span> <span data-ref="updated"></span></div>
    </div>
    <div class="pill"><span class="dot"></span><span data-ref="online"></span></div>
    <button class="icon-btn" type="button" data-zone="settings" aria-label="Settings"><ha-icon icon="mdi:cog-outline"></ha-icon></button>
  </header>

  <section class="machine">
    <div class="m-panel">
      <div class="knob-wrap">
        <svg class="knob-ring" viewBox="0 0 100 100" aria-hidden="true">${KNOB_TRACK}${KNOB_LEDS}</svg>
        <div class="knob" data-ref="knob"><i></i></div>
        <div class="knob-gloss" aria-hidden="true"><i data-ref="kgloss"></i></div>
      </div>
      <div class="lcd" data-zone="program" data-ref="program">
        <div class="lcd-top">
          <div class="lcd-ico"><ha-icon data-ref="statusIcon"></ha-icon></div>
          <div class="lcd-status marq" data-ref="statusMarq"><span class="mi" data-ref="statusLabel"></span></div>
          <div class="seg7" data-ref="seg7" role="img">${SEG7_SVG}</div>
        </div>
        <div class="lcd-mid">
          <img class="prog-img" data-ref="progImg" alt="" hidden>
          <div class="lcd-sum marq" data-ref="sumMarq"><span class="mi" data-ref="summary"></span></div>
          <div class="lcd-eta" data-ref="eta"></div>
        </div>
        <div class="lcd-steps" data-ref="steps">${STEPS_HTML}</div>
        <div class="lcd-icons" data-ref="icons">
          <span class="li" data-zone="door" data-ref="doorPart"><ha-icon data-ref="doorIcon"></ha-icon></span>
          <span class="li" data-zone="child_lock" data-ref="childPart"><ha-icon icon="mdi:baby-face-outline"></ha-icon></span>
          <span class="li" data-ref="soakPart"><ha-icon icon="mdi:chart-bubble"></ha-icon></span>
          <span class="li" data-ref="ironPart"><ha-icon icon="mdi:iron-outline"></ha-icon></span>
        </div>
      </div>
    </div>

    <div class="porthole">
      <div class="halo"></div>
      <div class="cavity">
        <svg class="cav-clothes" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(50 62) scale(.82) translate(-50 -50)">${CLOTHES}</g></svg>
      </div>
      <div class="door">
      <div class="rim" data-ref="rim"></div>
      <div class="glass" data-ref="glass">
        ${DRUM_SVG}
        <svg class="clothes" viewBox="0 0 100 100" aria-hidden="true"><g class="cl-pos"><g class="cl-rot">${CLOTHES}</g></g></svg>
        ${DRIPS}
        <div class="spout"></div>
        <div class="water">
          <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
            <path class="w2" d="M0 12 q12.5 -7 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V100 H0 Z"/>
            <path class="w1" d="M0 18 q12.5 -6 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V100 H0 Z"/>
          </svg>
          <div class="impact" aria-hidden="true">${IMPACT}</div>
        </div>
        <div class="foam"></div>
        <div class="swirl"></div>
        <div class="vortex">${VORTEX}</div>
        <div class="rays"></div>
        <div class="drops" aria-hidden="true">${DROPS}</div>
        <div class="flung" aria-hidden="true">${FLUNG}</div>
        <div class="bubbles" aria-hidden="true">${bubbleMarkup(9, [3, 9], 11)}</div>
        <div class="suds" aria-hidden="true">${bubbleMarkup(18, [2, 5], 47)}</div>
        <svg class="clockface" viewBox="0 0 100 100" aria-hidden="true">${CLOCK}</svg>
        <div class="steam" aria-hidden="true">${STEAM}</div>
        <div class="sparkles" aria-hidden="true">${SPARKLES}</div>
        <div class="veil"><ha-icon icon="mdi:pause"></ha-icon></div>
        <div class="shade"></div>
        <div class="glint" data-ref="glint"></div>
        <div class="shine"></div>
      </div>
      </div>
      <svg class="gauge" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="swc-grad" x1="0" y1="0" x2="1" y2="1">
            <stop class="s1" offset="0"/><stop class="s2" offset="1"/>
          </linearGradient>
        </defs>
        <circle class="gauge-track" cx="100" cy="100" r="90"/>
        <circle class="gauge-arc" data-ref="arc" cx="100" cy="100" r="90" stroke="url(#swc-grad)"
                stroke-dasharray="565.5" stroke-dashoffset="565.5"/>
        <circle class="motor-arc" data-ref="motorArc" cx="100" cy="100" r="76"
                stroke-dasharray="477.5" stroke-dashoffset="477.5"/>
      </svg>
      <div class="readout" role="img" data-ref="ring">
        <ha-icon class="done-icon" icon="mdi:check-bold"></ha-icon>
        <ha-icon class="lock-ico" icon="mdi:lock-clock"></ha-icon>
        <div class="remain"><span class="num" data-ref="remainNum"></span><span class="unit" data-ref="remainUnit"></span></div>
        <div class="remain-label" data-ref="remainLabel"></div>
        <div class="motor" data-ref="motorChip" hidden><ha-icon icon="mdi:engine-outline"></ha-icon><span data-ref="motorVal"></span></div>
      </div>
    </div>

    <div class="orb orb-rinse" data-zone="rinse" data-ref="tileRinse" title="Rinse">
      <ha-icon icon="mdi:water-outline"></ha-icon><b data-ref="valRinse"></b><small data-ref="subRinse"></small>
    </div>
    <div class="orb orb-spin" data-zone="spin" data-ref="tileSpin" title="Spin">
      <ha-icon icon="mdi:autorenew"></ha-icon><b data-ref="valSpin"></b><small data-ref="subSpin"></small>
    </div>
    <div class="orb orb-temp" data-zone="temp" data-ref="tileTemp" title="Temperature">
      <ha-icon icon="mdi:thermometer"></ha-icon><b data-ref="valTemp"></b><small data-ref="subTemp"></small>
    </div>
  </section>

  <footer class="foot" data-ref="foot">
    <div class="chips" data-ref="chips">
      <div class="chip" data-ref="optPart"><ha-icon icon="mdi:tune-variant"></ha-icon><span data-ref="optText"></span></div>
    </div>
    <div class="controls" data-ref="controls">
      <button class="round" type="button" data-zone="pause" data-ref="btnPause" aria-label="Pause" title="Pause"><ha-icon icon="mdi:pause"></ha-icon></button>
      <button class="round" type="button" data-zone="stop" data-ref="btnStop" aria-label="Stop" title="Stop"><ha-icon icon="mdi:stop"></ha-icon></button>
      <button class="round big" type="button" data-zone="start" data-ref="btnStart" aria-label="Start / Resume" title="Start / Resume"><ha-icon icon="mdi:play"></ha-icon></button>
    </div>
  </footer>

  <div class="warn" data-ref="warn" hidden></div>
  <div class="skeleton" aria-hidden="true"></div>
</div>
</div>
</ha-card>`;

/* -------------------------------- CSS -------------------------------- */

const STYLE = `
:host{display:block}
[hidden]{display:none!important}
ha-card{overflow:hidden}
.container{container-type:inline-size;container-name:swc}

.root{
  --swc-accent:var(--primary-color);
  --swc-dim:var(--secondary-text-color);
  --swc-line:color-mix(in srgb,var(--primary-text-color) 14%,transparent);
  --swc-glow:color-mix(in srgb,var(--swc-accent) 55%,transparent);
  --swc-metal-hi:color-mix(in srgb,var(--primary-text-color) 30%,var(--card-background-color));
  --swc-metal-mid:color-mix(in srgb,var(--primary-text-color) 14%,var(--card-background-color));
  --swc-metal-lo:color-mix(in srgb,var(--primary-text-color) 6%,var(--card-background-color));
  position:relative;isolation:isolate;display:grid;gap:12px;padding:16px;color:var(--primary-text-color);
  grid-template-columns:minmax(0,460px);justify-content:center;
  grid-template-areas:"head" "machine" "foot" "warn";
}
.root[data-appearance="dark"]{
  --primary-text-color:#f3f6fb;--secondary-text-color:#aab4c3;--card-background-color:#10151d;
  --success-color:#38d27c;--warning-color:#ffb547;--error-color:#ff5f5f;--swc-accent:#3ea6ff;color-scheme:dark;
}
@container swc (min-width:600px){.root{padding:22px}}

.bg{position:absolute;inset:0;z-index:-2;background-size:cover;background-position:center;
  background-image:var(--swc-bg-image,none),
    radial-gradient(90% 70% at 15% 100%,color-mix(in srgb,var(--warning-color) 24%,transparent),transparent 70%),
    radial-gradient(70% 60% at 85% 0%,color-mix(in srgb,var(--swc-accent) 20%,transparent),transparent 70%),
    linear-gradient(160deg,color-mix(in srgb,var(--card-background-color) 92%,var(--primary-text-color)),var(--card-background-color))}
.scrim{position:absolute;inset:0;z-index:-1;background:color-mix(in srgb,var(--card-background-color) 50%,transparent)}
.root[data-appearance="dark"] .scrim{background:color-mix(in srgb,var(--card-background-color) 62%,transparent)}

/* vùng bấm được */
[data-zone]{position:relative;cursor:default;-webkit-tap-highlight-color:transparent;outline:none}
[data-zone].actionable{cursor:pointer}
.root.card-actionable{cursor:pointer}
[data-zone].actionable:focus-visible{box-shadow:0 0 0 2px var(--swc-accent)}
[data-zone].actionable::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transform:scale(.4);
  background:radial-gradient(circle,color-mix(in srgb,var(--primary-text-color) 22%,transparent) 10%,transparent 70%);
  transition:opacity .45s,transform .45s}
[data-zone].actionable:active::after{opacity:1;transform:scale(1);transition-duration:0s}

/* ---- header ---- */
.head{grid-area:head;display:flex;align-items:center;gap:10px;min-width:0}
.head-text{flex:1;min-width:0}
h2{margin:0;font-size:1.2rem;font-weight:600;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sub{color:var(--swc-dim);font-size:.82rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pill{display:flex;align-items:center;gap:6px;flex:none;padding:4px 10px;border-radius:999px;font-size:.82rem;font-weight:600;
  color:var(--success-color);background:color-mix(in srgb,var(--success-color) 14%,transparent)}
.dot{width:8px;height:8px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}
.root[data-online="false"] .pill{color:var(--error-color);background:color-mix(in srgb,var(--error-color) 14%,transparent)}
.icon-btn{all:unset;box-sizing:border-box;position:relative;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;flex:none;
  color:var(--swc-dim);--mdc-icon-size:22px;overflow:hidden}

/* ================= MÁY GIẶT ================= */
.machine{grid-area:machine;position:relative;container-type:inline-size;width:100%;aspect-ratio:100/116;
  border-radius:min(6.5cqi,30px);overflow:visible;transition:filter .5s,opacity .5s;
  background:linear-gradient(160deg,var(--swc-metal-hi) 0%,var(--swc-metal-mid) 38%,var(--swc-metal-lo) 62%,var(--swc-metal-mid) 100%);
  border:1px solid var(--swc-line);
  box-shadow:0 18px 40px color-mix(in srgb,var(--primary-text-color) 14%,transparent),
             inset 0 1px 0 color-mix(in srgb,var(--primary-text-color) 24%,transparent)}
.root[data-online="false"] .machine{filter:saturate(.45);opacity:.85}

/* bảng điều khiển phía trên */
.m-panel{position:absolute;top:0;left:0;right:0;height:28cqi;display:flex;align-items:center;gap:3cqi;padding:0 3.5cqi;border-bottom:1px solid var(--swc-line)}
.knob-wrap{flex:none;position:relative;width:17cqi;height:17cqi}
/* ổ lõm chứa núm */
.knob-wrap::before{content:"";position:absolute;left:50%;top:50%;width:13.6cqi;height:13.6cqi;margin:-6.8cqi 0 0 -6.8cqi;border-radius:50%;
  background:radial-gradient(circle at 50% 38%,#202938,#080c12 72%);
  box-shadow:inset 0 2px 6px #000,0 1px 0 rgba(255,255,255,.1)}
.knob-ring{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ktrack{fill:none;stroke:var(--swc-accent);stroke-opacity:.16;stroke-width:.9;stroke-linecap:round}
.kled{fill:var(--swc-accent);opacity:.2;transition:opacity .25s;transform-box:fill-box;transform-origin:center}
.kled.on{opacity:1;filter:drop-shadow(0 0 2px var(--swc-accent)) drop-shadow(0 0 6px var(--swc-glow))}
.kled.trail{opacity:.95;filter:drop-shadow(0 0 3px var(--swc-accent))}
.root[data-active="true"] .kled.on{animation:swc-kbreath 2.2s ease-in-out infinite}
.root[data-panel="off"] .kled.on{opacity:.25;filter:none;animation:none}
@keyframes swc-kbreath{0%,100%{transform:scale(1);opacity:.82}50%{transform:scale(1.4);opacity:1}}
@keyframes swc-kturn{0%{filter:brightness(1.35)}100%{filter:brightness(1)}}
/* núm kim loại: viền khía chống trượt + mặt xước tròn + ánh sáng đổi theo độ nghiêng */
.knob{position:absolute;left:50%;top:50%;width:11.2cqi;height:11.2cqi;margin:-5.6cqi 0 0 -5.6cqi;border-radius:50%;
  transform:rotate(var(--swc-knob,-135deg));transition:transform .95s cubic-bezier(.3,1.4,.5,1);
  background:conic-gradient(from 30deg,var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi));
  box-shadow:0 3px 9px rgba(0,0,0,.5),0 0 0 1px rgba(0,0,0,.45)}
.knob.turn{animation:swc-kturn .9s ease-out}
.knob::before{content:"";position:absolute;inset:0;border-radius:50%;
  background:repeating-conic-gradient(from 0deg,rgba(0,0,0,.34) 0 3deg,rgba(255,255,255,.1) 3deg 6deg);
  -webkit-mask:radial-gradient(circle,transparent 0 66%,#000 68%);mask:radial-gradient(circle,transparent 0 66%,#000 68%)}
.knob::after{content:"";position:absolute;inset:13%;border-radius:50%;
  background:repeating-radial-gradient(circle,rgba(255,255,255,.09) 0 .18cqi,rgba(0,0,0,.07) .18cqi .4cqi),
    conic-gradient(from 210deg,var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi));
  box-shadow:inset 0 1px 1px rgba(255,255,255,.35),inset 0 -1px 2px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.4)}
.knob i{position:absolute;left:50%;top:4%;z-index:2;width:8%;height:25%;border-radius:2px;transform:translateX(-50%);background:var(--swc-accent);
  box-shadow:0 0 7px var(--swc-glow),0 0 2px #fff inset}
.knob-gloss{position:absolute;left:50%;top:50%;width:11.2cqi;height:11.2cqi;margin:-5.6cqi 0 0 -5.6cqi;border-radius:50%;overflow:hidden;pointer-events:none}
.knob-gloss i{position:absolute;inset:0;will-change:transform;
  background:radial-gradient(ellipse 58% 42% at 34% 26%,rgba(255,255,255,.42),transparent 70%),linear-gradient(205deg,transparent 62%,rgba(255,255,255,.12))}

/* màn hình LCD 2 tầng */
.root{--swc-led:var(--swc-accent);--swc-fling:calc(var(--swc-rot,.7s)*2.2)}
.root[data-kind="paused"],.root[data-phase="unlock"]{--swc-led:var(--warning-color)}
.root[data-kind="finished"]{--swc-led:var(--success-color)}
.root[data-kind="error"]{--swc-led:var(--error-color)}
.lcd{flex:1;min-width:0;height:24cqi;display:flex;flex-direction:column;justify-content:center;gap:.9cqi;padding:1.6cqi 3cqi;
  border-radius:2.6cqi;overflow:hidden;--mdc-icon-size:max(16px,5.4cqi);
  background:color-mix(in srgb,var(--swc-accent) 9%,var(--card-background-color));
  border:1px solid color-mix(in srgb,var(--swc-accent) 38%,transparent);
  box-shadow:inset 0 0 14px color-mix(in srgb,var(--swc-accent) 22%,transparent)}
.lcd>*{position:relative;z-index:1}
.lcd::before{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;pointer-events:none;opacity:0;transform:translateX(-120%);
  background:linear-gradient(100deg,transparent,color-mix(in srgb,var(--swc-accent) 30%,transparent),transparent)}
.root[data-panel="on"][data-online="true"]:not([data-kind="off"]) .lcd::before{opacity:1;animation:swc-sweep 4.8s ease-in-out infinite}
.lcd-top{display:flex;align-items:center;gap:2cqi;min-height:6.6cqi}
.lcd-ico{flex:none;position:relative;display:grid;place-items:center;width:6cqi;height:6cqi;--mdc-icon-size:max(18px,5.6cqi)}
.lcd-ico ha-icon{display:block}
.lcd-status{flex:1;min-width:0;font-size:max(13px,4.4cqi);font-weight:700;line-height:1.2}
.seg7{flex:none;height:6.4cqi;display:flex;align-items:center}
.seg7 svg{height:6.4cqi;width:14.22cqi;flex:none;display:block;transform:skewX(-6deg);overflow:visible}
.sg{fill:var(--swc-led);opacity:.1;transition:opacity .2s}
.sg.on{opacity:1;filter:drop-shadow(0 0 1.1px var(--swc-led))}
.seg-colon{fill:var(--swc-led);opacity:.9}
.root[data-active="true"] .seg-colon{animation:swc-blink 1s steps(1) infinite}
.lcd-mid{display:flex;align-items:center;gap:1.6cqi;min-height:3.8cqi}
.prog-img{flex:none;width:4.4cqi;height:4.4cqi;border-radius:50%;object-fit:cover}
.lcd-sum{flex:1;min-width:0;font-size:max(10px,3.1cqi);color:var(--swc-dim)}
.lcd-eta{flex:none;font-size:max(10px,3.1cqi);font-weight:600;color:var(--swc-led);white-space:nowrap}
.marq{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0}
.marq.scroll{text-overflow:clip}
.marq.scroll .mi{display:inline-block;animation:swc-marq var(--marq-t,8s) ease-in-out infinite alternate}
.lcd-steps{display:flex;align-items:center;gap:1.2cqi;font-size:max(9px,2.7cqi);min-height:3cqi}
.st{display:flex;align-items:center;gap:.8cqi;color:var(--swc-dim);font-weight:600;white-space:nowrap}
.st em{font-style:normal}
.led{width:2.9cqi;height:2.9cqi;border-radius:50%;border:1px solid currentColor;display:grid;place-items:center;font-style:normal;font-size:max(7px,2cqi);line-height:1;opacity:.6}
.st[data-s="done"],.st[data-s="on"]{color:var(--swc-led)}
.st[data-s="done"] .led{background:var(--swc-led);color:var(--card-background-color);opacity:1}
.st[data-s="done"] .led::before{content:"\\2713";font-weight:700}
.st[data-s="on"] .led{background:var(--swc-led);opacity:1;box-shadow:0 0 6px var(--swc-led);animation:swc-led 1s ease-in-out infinite}
.ln{flex:1;height:1px;min-width:2cqi;background:var(--swc-line)}
.lcd-icons{display:flex;align-items:center;gap:.8cqi;min-height:4cqi}
.li{display:grid;place-items:center;padding:.3cqi 1.1cqi;border-radius:1.2cqi;color:var(--swc-dim);opacity:.3;--mdc-icon-size:max(13px,3.8cqi);transition:opacity .3s,color .3s}
.li[data-s="on"]{opacity:1;color:var(--swc-accent)}
.li[data-s="ok"]{opacity:1;color:var(--success-color)}
.li[data-s="warn"]{opacity:1;color:var(--warning-color)}
.li[data-s="warn"] ha-icon{animation:swc-beat 1.1s ease-in-out infinite}
.li[data-s="on"] ha-icon,.li[data-s="ok"] ha-icon,.li[data-s="warn"] ha-icon{filter:drop-shadow(0 0 4px currentColor)}

/* cửa tròn */
.porthole{position:absolute;left:50%;top:66cqi;width:72cqi;height:72cqi;transform:translate(-50%,-50%);perspective:1100px}
.rim{position:absolute;inset:0;border-radius:50%;
  background:conic-gradient(from 210deg,var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi),var(--swc-metal-lo),var(--swc-metal-hi));
  box-shadow:0 10px 26px color-mix(in srgb,var(--primary-text-color) 18%,transparent),inset 0 0 0 1px var(--swc-line),
             inset 0 0 0 2cqi color-mix(in srgb,var(--card-background-color) 55%,transparent)}
.glass{position:absolute;inset:7cqi;border-radius:50%;overflow:hidden;
  background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--swc-accent) 34%,var(--card-background-color)),var(--card-background-color) 78%);
  box-shadow:inset 0 0 3cqi color-mix(in srgb,var(--card-background-color) 80%,transparent)}
.drum-img{position:absolute;left:-3%;top:-3%;width:106%;height:106%;object-fit:cover;opacity:.9}
.water{position:absolute;inset:0;overflow:hidden;transform:translateY(82%);transition:transform 1.4s ease}
.water svg{position:absolute;left:0;top:0;width:200%;height:100%}
.w1{fill:color-mix(in srgb,var(--swc-accent) 55%,transparent)}
.w2{fill:color-mix(in srgb,var(--swc-accent) 32%,transparent)}
.swirl{position:absolute;inset:0;border-radius:50%;opacity:0;transition:opacity .8s;mix-blend-mode:screen;
  background:conic-gradient(from 0deg,transparent 0 12%,color-mix(in srgb,var(--swc-accent) 40%,transparent) 22%,transparent 34% 62%,
    color-mix(in srgb,var(--swc-accent) 30%,transparent) 74%,transparent 86%)}
.bubbles{position:absolute;inset:0;opacity:0;transition:opacity .8s}
.bub{position:absolute;left:var(--x);bottom:0;box-sizing:border-box;width:var(--s);height:var(--s);min-width:var(--s);min-height:var(--s);flex:none;border-radius:50%;will-change:transform,opacity;animation:swc-rise var(--t,4.5s) linear var(--d,0s) infinite;
  background:radial-gradient(circle at 32% 30%,color-mix(in srgb,#fff 55%,transparent) 0 14%,transparent 30%);
  border:1px solid color-mix(in srgb,var(--primary-text-color) 38%,transparent)}
.shade{position:absolute;inset:0;border-radius:50%;
  background:radial-gradient(circle,color-mix(in srgb,var(--card-background-color) 62%,transparent) 0%,transparent 62%)}
.shine{position:absolute;inset:0;border-radius:50%;
  background:linear-gradient(135deg,color-mix(in srgb,var(--primary-text-color) 22%,transparent) 0%,transparent 34%)}
.glint{position:absolute;inset:0;border-radius:50%;pointer-events:none;will-change:transform;
  background:radial-gradient(ellipse 62% 46% at 34% 27%,color-mix(in srgb,#fff 34%,transparent),transparent 72%)}
.rim{will-change:transform}

/* vòng đếm ngược nằm trên viền cửa */
.gauge{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.gauge-track{fill:none;stroke:color-mix(in srgb,var(--card-background-color) 65%,transparent);stroke-width:10}
.gauge-arc{fill:none;stroke-width:10;stroke-linecap:round;transform:rotate(-90deg);transform-origin:100px 100px;
  transition:stroke-dashoffset .8s ease,opacity .3s;filter:drop-shadow(0 0 5px var(--swc-glow))}
.s1{stop-color:var(--swc-accent)}
.s2{stop-color:color-mix(in srgb,var(--swc-accent) 55%,white)}

/* vòng mảnh: tốc độ động cơ (nằm sát mép kính) */
.motor-arc{fill:none;stroke:color-mix(in srgb,var(--swc-accent) 45%,white);stroke-width:3;stroke-linecap:round;opacity:0;
  transform:rotate(-90deg);transform-origin:100px 100px;transition:stroke-dashoffset .6s ease,opacity .4s}
.root[data-active="true"] .motor-arc{opacity:.9}
.halo{position:absolute;inset:0;border-radius:50%;border:2px solid transparent;opacity:0;pointer-events:none}

/* số phút ở giữa lồng giặt */
.readout{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;
  text-align:center;line-height:1;text-shadow:0 1px 10px color-mix(in srgb,var(--card-background-color) 85%,transparent)}
.remain{display:flex;align-items:baseline;gap:1.2cqi}
.num{font-size:max(28px,15cqi);font-weight:700;letter-spacing:-.02em}
.unit{font-size:max(12px,5cqi);font-weight:500}
.remain-label{margin-top:1cqi;font-size:max(10px,3.4cqi);color:var(--swc-dim)}
.motor{display:flex;align-items:center;gap:.8cqi;margin-top:1.6cqi;font-size:max(10px,3.2cqi);font-weight:600;--mdc-icon-size:max(12px,3.6cqi)}
.motor ha-icon{color:var(--swc-accent)}
.done-icon{display:none;--mdc-icon-size:max(38px,17cqi);color:var(--success-color)}

/* thông tin tròn đè lên mép cửa */
.orb{position:absolute;left:var(--x);top:var(--y);width:18cqi;height:18cqi;transform:translate(-50%,-50%);border-radius:50%;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5cqi;text-align:center;line-height:1;
  --mdc-icon-size:max(14px,4.6cqi);
  background:color-mix(in srgb,var(--card-background-color) 84%,transparent);
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
  border:1px solid color-mix(in srgb,var(--swc-accent) 50%,transparent);
  box-shadow:0 4px 14px color-mix(in srgb,var(--primary-text-color) 16%,transparent),0 0 12px color-mix(in srgb,var(--swc-accent) 24%,transparent)}
.orb ha-icon{color:var(--swc-accent)}
.orb b{font-size:max(12px,4.4cqi);font-weight:700}
.orb small{font-size:max(9px,2.8cqi);color:var(--swc-dim)}
.orb-rinse{--x:31.5cqi;--y:98cqi}
.orb-spin{--x:50cqi;--y:103cqi}
.orb-temp{--x:68.5cqi;--y:98cqi}

/* ---- footer ---- */
.foot{grid-area:foot;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}
.foot:has(.chips[hidden]){justify-content:center}
.chips{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.chip{position:relative;display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;overflow:hidden;
  font-size:.85rem;font-weight:600;white-space:nowrap;--mdc-icon-size:18px;
  background:color-mix(in srgb,var(--primary-text-color) 7%,transparent);border:1px solid var(--swc-line)}
.chip.warn{background:color-mix(in srgb,var(--warning-color) 18%,transparent);border-color:color-mix(in srgb,var(--warning-color) 50%,transparent);animation:swc-flash 1s ease-in-out infinite alternate}
.chip.ok{background:color-mix(in srgb,var(--success-color) 16%,transparent);border-color:color-mix(in srgb,var(--success-color) 35%,transparent)}
.controls{display:flex;align-items:center;gap:10px;margin-left:auto}
.foot:has(.chips[hidden]) .controls{margin-left:0}
.round{all:unset;box-sizing:border-box;position:relative;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;overflow:hidden;
  --mdc-icon-size:22px;color:var(--primary-text-color);
  background:color-mix(in srgb,var(--primary-text-color) 8%,transparent);border:1px solid var(--swc-line)}
.round.big{width:54px;height:54px;--mdc-icon-size:28px;color:var(--swc-accent);border:2px solid var(--swc-accent);
  background:color-mix(in srgb,var(--swc-accent) 18%,transparent);box-shadow:0 0 16px var(--swc-glow)}
.round[aria-disabled="true"]{opacity:.4;box-shadow:none}

.warn{grid-area:warn;font-size:.8rem;color:var(--warning-color);padding:6px 10px;border-radius:10px;word-break:break-all;
  background:color-mix(in srgb,var(--warning-color) 12%,transparent)}
.skeleton{display:none;position:absolute;inset:0;z-index:5;background:color-mix(in srgb,var(--card-background-color) 85%,transparent);animation:swc-pulse 1.4s ease-in-out infinite}
.root.loading .skeleton{display:block}

/* ================= HIỆU ỨNG THEO TRẠNG THÁI / GIAI ĐOẠN =================
   data-kind  : running | paused | finished | off | unknown | idle | error | unavailable
   data-phase : fill | wash | drain | rinse | spin | spin_final | tumble | unlock | generic | none
   data-active: đang chạy hoặc tạm dừng và còn online (hiệu ứng chạy; tạm dừng thì đóng băng)  */
@keyframes swc-spin{to{transform:rotate(360deg)}}
@keyframes swc-spin-rev{to{transform:rotate(-360deg)}}
@keyframes swc-tumble{from{transform:rotate(-140deg)}to{transform:rotate(140deg)}}
@keyframes swc-wave{to{transform:translateX(-25%)}}
@keyframes swc-bob{0%,100%{transform:translateY(42%)}50%{transform:translateY(38%)}}
@keyframes swc-fill{0%{transform:translateY(92%);opacity:1}88%{transform:translateY(44%);opacity:1}100%{transform:translateY(44%);opacity:0}}
@keyframes swc-drain{0%{transform:translateY(42%);opacity:1}88%{transform:translateY(96%);opacity:1}100%{transform:translateY(96%);opacity:0}}
@keyframes swc-rise{0%{transform:translateY(5.8cqi);opacity:0}12%{opacity:1}85%{opacity:.9}100%{transform:translateY(-55.7cqi);opacity:0}}
@keyframes swc-sway{from{transform:translateX(-35%)}to{transform:translateX(35%)}}
@keyframes swc-glow{0%,100%{filter:drop-shadow(0 0 4px var(--swc-glow))}50%{filter:drop-shadow(0 0 12px var(--swc-glow))}}
@keyframes swc-shake{0%{transform:translate(.5px,-.4px)}25%{transform:translate(-.5px,.4px)}50%{transform:translate(.4px,.5px)}75%{transform:translate(-.4px,-.5px)}100%{transform:translate(.5px,-.4px)}}
@keyframes swc-halo{0%{transform:scale(.96);opacity:.75}100%{transform:scale(1.2);opacity:0}}
@keyframes swc-pop{0%{transform:scale(.2);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes swc-blink{50%{opacity:.25}}
@keyframes swc-flash{to{opacity:.45}}
@keyframes swc-pulse{50%{opacity:.5}}

/* --- màu vòng đếm ngược theo trạng thái --- */
.root[data-kind="paused"]{--swc-glow:color-mix(in srgb,var(--warning-color) 55%,transparent)}
.root[data-kind="finished"]{--swc-glow:color-mix(in srgb,var(--success-color) 55%,transparent)}
.root[data-kind="error"]{--swc-glow:color-mix(in srgb,var(--error-color) 55%,transparent)}
.root[data-phase="unlock"]{--swc-glow:color-mix(in srgb,var(--warning-color) 55%,transparent)}
.root[data-kind="paused"] .gauge-arc,.root[data-phase="unlock"] .gauge-arc{stroke:var(--warning-color)}
.root[data-kind="finished"] .gauge-arc{stroke:var(--success-color)}
.root[data-kind="error"] .gauge-arc{stroke:var(--error-color)}
.root:is([data-kind="off"],[data-kind="unknown"],[data-kind="unavailable"],[data-kind="idle"]) .gauge-arc{stroke:var(--swc-dim)}

/* --- trạng thái không chạy --- */
.root:is([data-kind="off"],[data-kind="unknown"],[data-kind="unavailable"]) .machine{filter:grayscale(.9) brightness(.78)}
.root[data-panel="off"] .lcd{opacity:.35}
.root[data-panel="off"] .knob i{opacity:.25;box-shadow:none}
.root[data-kind="error"] .lcd-status{color:var(--error-color)}
.root[data-kind="finished"] .lcd{border-color:color-mix(in srgb,var(--success-color) 55%,transparent);box-shadow:inset 0 0 14px color-mix(in srgb,var(--success-color) 25%,transparent)}
.root[data-kind="finished"] .water{transform:translateY(100%)}
.root[data-kind="finished"] .remain{display:none}
.root[data-kind="finished"] .done-icon{display:block;animation:swc-pop .6s cubic-bezier(.2,1.6,.4,1) both}
.root[data-kind="finished"] .halo{border-color:var(--success-color);animation:swc-halo 2.6s ease-out infinite}
.root[data-phase="unlock"] .halo{border-color:var(--warning-color);animation:swc-halo 1.2s ease-out infinite}

/* --- tạm dừng: đóng băng mọi chuyển động, số phút nhấp nháy --- */
/* --- tạm dừng: đóng băng mọi chuyển động (trừ số phút nhấp nháy, chữ chạy) --- */
.root[data-paused="true"] *:not(.remain):not(.seg7):not(.mi),
.root[data-paused="true"] *::before,.root[data-paused="true"] *::after{animation-play-state:paused!important}
.root[data-paused="true"] .remain,.root[data-paused="true"] .seg7{animation:swc-blink 1.4s steps(1) infinite}
.root[data-paused="true"] .seg-colon{animation:none!important;opacity:.9}
.root[data-kind="paused"] .machine{filter:saturate(.75)}
.root[data-paused="true"] .veil{opacity:1}

/* --- đang chạy: chung --- */
.root[data-active="true"] .gauge-arc{animation:swc-glow 2.4s ease-in-out infinite}
.root[data-active="true"] .w1{animation:swc-wave 3.2s linear infinite}
.root[data-active="true"] .w2{animation:swc-wave 5.2s linear infinite reverse}

/* --- đang giặt / chưa rõ giai đoạn: nước đầy, lồng đảo qua lại, nhiều bọt --- */
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]) .water{transform:translateY(42%);animation:swc-bob 3.2s ease-in-out infinite}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]) .drum-img{animation:swc-tumble var(--swc-rot,4.5s) ease-in-out infinite alternate}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]) .swirl{opacity:.7;animation:swc-spin 6s linear infinite}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]) .bubbles{opacity:1}

/* --- nạp nước: nước dâng dần, lồng đứng yên, vài bọt --- */
.root[data-active="true"][data-phase="fill"] .water{animation:swc-fill 7s ease-out infinite}
.root[data-active="true"][data-phase="fill"] .bubbles{opacity:0}

/* --- xả nước: nước rút xuống, xoáy ngược nhanh --- */
.root[data-active="true"][data-phase="drain"] .water{animation:swc-drain 6s ease-in infinite}
.root[data-active="true"][data-phase="drain"] .swirl{opacity:.3;animation:swc-spin-rev 1.6s linear infinite}
.root[data-active="true"][data-phase="drain"] .drum-img{animation:swc-spin-rev var(--swc-rot,3s) linear infinite}

/* --- đang xả: nước trong, lồng quay một chiều, ít bọt --- */
.root[data-active="true"][data-phase="rinse"] .water{transform:translateY(46%);animation:swc-bob 3.6s ease-in-out infinite}
.root[data-active="true"][data-phase="rinse"] .drum-img{animation:swc-spin var(--swc-rot,7s) linear infinite}
.root[data-active="true"][data-phase="rinse"] .swirl{opacity:.5;animation:swc-spin 8s linear infinite}
.root[data-active="true"][data-phase="rinse"] .bubbles{opacity:.5}

/* --- vắt: hết nước, lồng quay rất nhanh theo rpm thật, vệt tốc độ; vắt cuối thì rung --- */
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .water{transform:translateY(100%)}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .drum-img{animation:swc-spin var(--swc-rot,.7s) linear infinite;filter:blur(1.2px)}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .swirl{opacity:.9;animation:swc-spin .6s linear infinite;
  background:repeating-conic-gradient(from 0deg,color-mix(in srgb,var(--swc-accent) 45%,transparent) 0 6deg,transparent 6deg 24deg)}
.root[data-active="true"][data-phase="spin_final"] .machine{animation:swc-shake .12s linear infinite}

/* --- đảo cuối: không nước, lồng đảo chậm chống nhăn --- */
.root[data-active="true"][data-phase="tumble"] .water{transform:translateY(100%)}
.root[data-active="true"][data-phase="tumble"] .drum-img{animation:swc-tumble var(--swc-rot,7s) ease-in-out infinite alternate}

/* --- chờ mở khóa cửa: lồng đứng yên, vòng sáng hổ phách lan ra, chip khóa nhấp nháy --- */
.root[data-active="true"][data-phase="unlock"] .water{transform:translateY(100%)}
/* ================= v1.4: hiệu ứng LCD + lồng giặt ================= */
@keyframes swc-sweep{0%{transform:translateX(-120%)}60%,100%{transform:translateX(330%)}}
@keyframes swc-led{50%{opacity:.35}}
@keyframes swc-marq{0%,12%{transform:translateX(0)}88%,100%{transform:translateX(var(--marq-d,0px))}}
@keyframes swc-drip{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(5.5cqi);opacity:0}}
/* icon trạng thái trên LCD: chỉ icon hình tròn (vắt) mới xoay; icon khác lắc nhẹ hoặc nhấp nhô lên xuống */
@keyframes swc-wiggle{from{transform:rotate(-8deg)}to{transform:rotate(8deg)}}
@keyframes swc-bob{from{transform:translateY(-7%)}to{transform:translateY(9%)}}
@keyframes swc-sink{from{transform:translateY(-9%);opacity:1}to{transform:translateY(17%);opacity:.55}}
@keyframes swc-shiver{from{transform:translateX(-8%) rotate(-4deg)}to{transform:translateX(8%) rotate(4deg)}}
@keyframes swc-rock{from{transform:rotate(-14deg)}to{transform:rotate(14deg)}}
@keyframes swc-hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-12%)}}
@keyframes swc-beat{0%,56%,100%{transform:scale(1)}14%{transform:scale(1.28)}28%{transform:scale(1)}42%{transform:scale(1.2)}}
@keyframes swc-stream{to{background-position:0 5cqi}}
@keyframes swc-fall{0%{transform:translateY(0);opacity:0}12%{opacity:1}80%{opacity:1}100%{transform:translateY(34cqi);opacity:0}}
@keyframes swc-fling{0%{transform:translateX(3cqi) scaleX(.4);opacity:0}18%{opacity:.95}100%{transform:translateX(27cqi) scaleX(1.5);opacity:0}}
@keyframes swc-flop{from{transform:scale(1,1) rotate(-6deg)}to{transform:scale(1.12,.86) rotate(7deg)}}
@keyframes swc-twinkle{0%,100%{transform:scale(0) rotate(0);opacity:0}50%{transform:scale(1) rotate(45deg);opacity:1}}
@keyframes swc-steam{0%{transform:translate(0,6cqi) scale(.7,.8);opacity:0}25%{opacity:.55}100%{transform:translate(2.4cqi,-26cqi) scale(1.3,1.2);opacity:0}}

/* icon trạng thái trên LCD, động theo giai đoạn */
.lcd-ico::after{content:"";position:absolute;left:50%;top:-10%;width:1.1cqi;height:1.6cqi;margin-left:-.55cqi;opacity:0;
  border-radius:50% 50% 50% 50%/65% 65% 35% 35%;background:color-mix(in srgb,var(--swc-accent) 70%,white)}
.root[data-active="true"][data-phase="fill"] .lcd-ico::after{animation:swc-drip 1.1s ease-in infinite}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]) .lcd-ico ha-icon{animation:swc-wiggle 1.2s ease-in-out infinite alternate}
.root[data-active="true"][data-phase="fill"] .lcd-ico ha-icon{animation:swc-bob 1.1s ease-in-out infinite alternate}
.root[data-active="true"][data-phase="drain"] .lcd-ico ha-icon{animation:swc-sink 1.2s ease-in infinite alternate}
.root[data-active="true"][data-phase="rinse"] .lcd-ico ha-icon{animation:swc-hop 1.2s ease-in-out infinite}
.root[data-active="true"][data-phase="spin"] .lcd-ico ha-icon{animation:swc-spin .6s linear infinite}
.root[data-active="true"][data-phase="spin_final"] .lcd-ico ha-icon{animation:swc-shiver .28s ease-in-out infinite alternate}
.root[data-active="true"][data-phase="tumble"] .lcd-ico ha-icon{animation:swc-wiggle 2.2s ease-in-out infinite alternate}
.root[data-active="true"][data-phase="unlock"] .lcd-ico ha-icon{animation:swc-beat 1.1s ease-in-out infinite}
.root[data-kind="finished"] .lcd-ico ha-icon{animation:swc-pop .6s cubic-bezier(.2,1.6,.4,1) both}

/* các lớp hiệu ứng trong kính cửa: mặc định ẩn */
.foam,.suds,.vortex,.rays,.drops,.flung,.steam,.sparkles,.veil,.clockface{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity .6s}
.clothes{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .6s}
.cl-pos{transform-origin:50px 50px;transition:transform 1.2s ease}
.cl{opacity:.95;transform-box:fill-box;transform-origin:center}
.gb{fill:var(--c,#8aa4c0);stroke:#000;stroke-opacity:.55;stroke-width:.7;stroke-linejoin:round}
.gs{fill:#000;opacity:.2}
.gh{fill:#fff;opacity:.22}
.gl{fill:none;stroke:#000;stroke-opacity:.5;stroke-width:.6;stroke-linecap:round;stroke-linejoin:round}
.root[data-active="true"] .clothes,.root[data-kind="finished"] .clothes{opacity:.9}
.root[data-kind="finished"] .clothes{transform:translateY(13%)}

/* giặt / chưa rõ / xả / đảo cuối: quần áo lộn vòng, nhào qua lại */
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"],[data-phase="rinse"],[data-phase="tumble"]) .clothes{animation:swc-tumble var(--swc-rot,4.5s) ease-in-out infinite alternate}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"],[data-phase="rinse"],[data-phase="tumble"]) .cl{animation:swc-flop 1.8s ease-in-out infinite alternate}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"],[data-phase="rinse"],[data-phase="tumble"]) .c2{animation-delay:-.6s}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"],[data-phase="rinse"],[data-phase="tumble"]) .c3{animation-delay:-1.1s}
/* nạp / xả nước: quần áo nằm đống dưới đáy, nhấp nhô trong nước */
.root[data-active="true"]:is([data-phase="fill"],[data-phase="drain"]) .cl-pos{transform:translateY(17%)}
.root[data-active="true"][data-phase="fill"] .cl{animation:swc-flop 2.2s ease-in-out infinite alternate}
.root[data-active="true"][data-phase="drain"] .clothes{animation:swc-slosh 1.6s ease-in-out infinite alternate}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .clothes{animation:swc-spin var(--swc-rot,.7s) linear infinite}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .cl-pos{transform:scale(1.32)}

/* nạp nước: nhiều tia nước cong tỏa ra như vòi thật, bắn tung và gợn sóng trên mặt nước */
@keyframes swc-flow{to{stroke-dashoffset:-12}}
@keyframes swc-burst{0%,36%{opacity:0}42%,70%{opacity:1}78%,100%{opacity:0}}
@keyframes swc-gush{0%,100%{opacity:.9}50%{opacity:1}}
@keyframes swc-slosh{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}
@keyframes swc-rip{0%{transform:scale(.2);opacity:.9}100%{transform:scale(1.2);opacity:0}}
@keyframes swc-splash{0%{transform:translate(0,0);opacity:0}15%{opacity:1}45%{transform:translate(calc(var(--dx)*.6),-3cqi)}100%{transform:translate(var(--dx),.8cqi);opacity:0}}
@keyframes swc-vort{0%,22%{opacity:0}46%,86%{opacity:.95}100%{opacity:0}}
@keyframes swc-drop{
  0%{transform:translateY(0) scale(.25);opacity:0;animation-timing-function:ease-out}
  5%{transform:translateY(0) scale(1);opacity:1;animation-timing-function:cubic-bezier(.55,0,1,.5)}
  44%{transform:translateY(var(--fall)) scaleY(1.45);opacity:1}
  46%,100%{transform:translateY(var(--fall)) scaleY(1.45);opacity:0}}
@keyframes swc-rip2{0%{transform:scale(.2);opacity:.9}28%{transform:scale(1.1);opacity:0}100%{transform:scale(1.1);opacity:0}}
@keyframes swc-splash2{0%{transform:translate(0,0);opacity:0}5%{opacity:1}14%{transform:translate(calc(var(--dx)*.6),-2.6cqi)}26%{transform:translate(var(--dx),.6cqi);opacity:0}100%{opacity:0}}
.dr{position:absolute;left:var(--x);top:-3%;width:var(--sz);height:var(--sz);margin-left:calc(var(--sz)/-2);opacity:0;pointer-events:none}
.dr::before{content:"";position:absolute;inset:0;border-radius:50% 0 50% 50%;transform:rotate(-45deg);
  background:radial-gradient(circle at 36% 64%,rgba(255,255,255,.95) 0 14%,transparent 34%),
    linear-gradient(160deg,color-mix(in srgb,#fff 70%,var(--swc-accent)),color-mix(in srgb,var(--swc-accent) 60%,#fff));
  border:1px solid color-mix(in srgb,#fff 65%,transparent);box-shadow:0 0 5px color-mix(in srgb,var(--swc-accent) 60%,transparent)}
.spout{position:absolute;left:39%;width:22%;top:-1%;height:4.5%;border-radius:0 0 50% 50%/0 0 100% 100%;opacity:0;transition:opacity .4s;
  background:linear-gradient(180deg,var(--swc-metal-hi),var(--swc-metal-lo));box-shadow:0 2px 6px color-mix(in srgb,#000 35%,transparent)}
.root[data-active="true"][data-phase="fill"] .spout{opacity:1}
.root[data-active="true"][data-phase="fill"] .dr{animation:swc-drop var(--t,2s) linear var(--d,0s) infinite}
.impact{position:absolute;inset:0;opacity:0;transition:opacity .4s;pointer-events:none}
.rip{position:absolute;left:var(--x);top:15%;width:5cqi;height:1.2cqi;margin:-.6cqi 0 0 -2.5cqi;border-radius:50%;opacity:0;
  border:1px solid color-mix(in srgb,#fff 70%,transparent)}
.sp{position:absolute;left:var(--x);top:14%;width:.9cqi;height:.9cqi;margin:-.45cqi 0 0 -.45cqi;border-radius:50%;opacity:0;
  background:color-mix(in srgb,#fff 75%,var(--swc-accent))}
.root[data-active="true"][data-phase="fill"] .impact{opacity:1}
.root[data-active="true"][data-phase="fill"] .rip{animation:swc-rip2 var(--t,2s) ease-out var(--d,0s) infinite}
.root[data-active="true"][data-phase="fill"] .sp{animation:swc-splash2 var(--t,2s) ease-out var(--d,0s) infinite}

/* xả nước: mực nước rút, xoáy nhiều vòng quay nhanh dần vào lỗ thoát ở đáy lồng */
.vortex{inset:auto;left:21%;top:52%;width:58%;height:58%;transform:scaleY(.38)}
.vortex svg{width:100%;height:100%;overflow:visible}
.vr{fill:none;stroke:color-mix(in srgb,var(--swc-accent) 40%,white);stroke-opacity:.8;stroke-width:3;stroke-linecap:round;transform-origin:50px 50px}
.root[data-active="true"][data-phase="drain"] .vortex{animation:swc-vort 6s ease-in infinite}
.root[data-active="true"][data-phase="drain"] .vr1{animation:swc-spin-rev 1.6s linear infinite}
.root[data-active="true"][data-phase="drain"] .vr2{animation:swc-spin-rev 1.1s linear infinite}
.root[data-active="true"][data-phase="drain"] .vr3{animation:swc-spin-rev .75s linear infinite}
.root[data-active="true"][data-phase="drain"] .vr4{animation:swc-spin-rev .5s linear infinite}

/* xả: nước trong, giọt nước rơi và tia sáng */
.rays{border-radius:50%;mix-blend-mode:screen;
  background:repeating-conic-gradient(from 0deg,color-mix(in srgb,#fff 55%,transparent) 0 2.5deg,transparent 2.5deg 30deg);
  -webkit-mask:radial-gradient(circle,transparent 0 14%,#000 40%,transparent 75%);mask:radial-gradient(circle,transparent 0 14%,#000 40%,transparent 75%)}
.root[data-active="true"][data-phase="rinse"] .rays{opacity:.4;animation:swc-spin 16s linear infinite}
.drp{position:absolute;left:var(--x);top:-6%;width:1.5cqi;height:2.4cqi;opacity:0;border-radius:50% 50% 50% 50%/62% 62% 38% 38%;
  background:linear-gradient(180deg,color-mix(in srgb,#fff 80%,transparent),color-mix(in srgb,var(--swc-accent) 70%,white))}
.root[data-active="true"][data-phase="rinse"] .drops{opacity:1}
.root[data-active="true"][data-phase="rinse"] .drp{animation:swc-fall var(--t,2s) ease-in var(--d,0s) infinite}

/* vắt: giọt nước văng ra thành lồng theo lực ly tâm (đầu sáng + đuôi), cả lớp xoáy chậm theo lồng, thành lồng ướt */
@keyframes swc-fling2{0%{transform:translateX(6cqi) scaleX(.3);opacity:0}12%{opacity:1}80%{transform:translateX(21cqi) scaleX(1);opacity:1}100%{transform:translateX(24cqi) scaleX(.6);opacity:0}}
@keyframes swc-wet{0%,100%{opacity:.5}50%{opacity:.85}}
.fl{position:absolute;inset:0;transform:rotate(var(--a,0deg))}
.fl b{position:absolute;left:50%;top:50%;width:calc(6cqi*var(--w,1));height:1.15cqi;margin-top:-.575cqi;border-radius:1cqi;opacity:0;transform-origin:100% 50%;
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--swc-accent) 45%,white) 55%,#fff);
  box-shadow:0 0 6px color-mix(in srgb,var(--swc-accent) 70%,transparent)}
.flung::after{content:"";position:absolute;inset:0;border-radius:50%;opacity:0;
  box-shadow:inset 0 0 5cqi color-mix(in srgb,var(--swc-accent) 65%,white)}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .flung{opacity:1;animation:swc-spin calc(var(--swc-rot,.7s)*6) linear infinite}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .flung::after{animation:swc-wet 1.2s ease-in-out infinite}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]) .fl b{
  animation:swc-fling2 calc(var(--swc-fling,1.4s)*var(--v,1)) cubic-bezier(.4,0,.9,.7) calc(var(--swc-fling,1.4s)*var(--k,0)*-.0385) infinite}

/* chờ mở khóa: icon khóa đập nhịp (vòng sáng hổ phách đã có ở .halo) */
.lock-ico{display:none;--mdc-icon-size:max(18px,6.4cqi);color:var(--warning-color);margin-bottom:1cqi}
.root[data-phase="unlock"] .lock-ico{display:block;animation:swc-beat 1.1s ease-in-out infinite}

/* hoàn tất: lấp lánh + hơi ấm bốc lên */
.stm{position:absolute;left:var(--x);bottom:-4%;width:8cqi;height:20cqi;margin-left:-4cqi;border-radius:50%;opacity:0;filter:blur(1.4cqi);
  background:radial-gradient(ellipse at 50% 60%,color-mix(in srgb,var(--warning-color) 45%,white),transparent 70%)}
.root[data-kind="finished"] .steam{opacity:1}
.root[data-kind="finished"] .stm{animation:swc-steam 4.2s ease-out var(--d,0s) infinite}
.spk{position:absolute;left:var(--x);top:var(--y);width:var(--s);height:var(--s);margin:calc(var(--s)/-2) 0 0 calc(var(--s)/-2);opacity:0;
  background:color-mix(in srgb,var(--warning-color) 30%,white);clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)}
.root[data-kind="finished"] .sparkles{opacity:1}
.root[data-kind="finished"] .spk{animation:swc-twinkle 2.2s ease-in-out var(--d,0s) infinite}

/* tạm dừng: lớp phủ ⏸ (hiện bằng quy tắc data-paused ở trên) */
.veil{display:grid;place-items:center;background:color-mix(in srgb,var(--card-background-color) 38%,transparent);--mdc-icon-size:max(56px,26cqi);color:var(--warning-color)}
.veil ha-icon{opacity:.3}

/* hẹn giờ: mặt đồng hồ, kim quay */
.clockface{fill:none;stroke:color-mix(in srgb,var(--swc-accent) 55%,white);stroke-width:1.6;stroke-linecap:round}
.root[data-delay="true"] .clockface{opacity:.55}
.cf-h,.cf-m{transform-origin:50px 50px;stroke-width:2.4}
.cf-m{animation:swc-spin 6s linear infinite}
.cf-h{animation:swc-spin 72s linear infinite}

/* ================= v1.6: thanh tiến trình, màu nền theo giai đoạn, cửa hé ================= */
/* tiến trình nằm ngay trên dải Giặt → Xả → Vắt → Xong: vệt màu đầy dần + nốt sáng chạy ở đầu vệt */
@keyframes swc-streak{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}
@keyframes swc-node{0%,100%{transform:translate(-50%,-50%) scale(1);box-shadow:0 0 5px 1px var(--swc-led)}50%{transform:translate(-50%,-50%) scale(1.35);box-shadow:0 0 10px 3px var(--swc-led)}}
.ln{position:relative;overflow:visible;height:3px;border-radius:2px;background:color-mix(in srgb,var(--primary-text-color) 14%,transparent)}
.lf{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:2px;overflow:hidden;transition:width .8s ease;
  background:linear-gradient(90deg,color-mix(in srgb,var(--swc-led) 55%,transparent),var(--swc-led));box-shadow:0 0 6px color-mix(in srgb,var(--swc-led) 60%,transparent)}
.lf::after{content:"";position:absolute;top:0;bottom:0;left:0;width:45%;opacity:0;
  background:linear-gradient(90deg,transparent,rgba(255,255,255,.95),transparent)}
.ln.run .lf::after{opacity:1;animation:swc-streak 1.8s ease-in-out infinite}
.ld{position:absolute;top:50%;left:0;width:7px;height:7px;border-radius:50%;opacity:0;background:#fff;transform:translate(-50%,-50%);
  transition:left .8s ease,opacity .3s}
.ln.run .ld{opacity:1;animation:swc-node 1.2s ease-in-out infinite}

/* màu nền đổi mượt theo giai đoạn */
.root{--swc-tint:transparent}
.tint{position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.4;background-color:var(--swc-tint);transition:background-color 1.6s ease;
  -webkit-mask-image:radial-gradient(120% 90% at 50% 62%,#000 0%,rgba(0,0,0,.55) 55%,transparent 100%);
  mask-image:radial-gradient(120% 90% at 50% 62%,#000 0%,rgba(0,0,0,.55) 55%,transparent 100%)}
.root[data-active="true"][data-phase="fill"]{--swc-tint:#2f9bff}
.root[data-active="true"]:is([data-phase="wash"],[data-phase="generic"]){--swc-tint:#2f6fe0}
.root[data-active="true"][data-phase="drain"]{--swc-tint:#5a62d6}
.root[data-active="true"][data-phase="rinse"]{--swc-tint:#31c7d4}
.root[data-active="true"]:is([data-phase="spin"],[data-phase="spin_final"]){--swc-tint:#9fb8ff}
.root[data-active="true"][data-phase="tumble"]{--swc-tint:#b07fe0}
.root[data-active="true"][data-phase="unlock"]{--swc-tint:#ffb547}
.root[data-kind="paused"][data-active]{--swc-tint:#ffb547}
.root[data-kind="finished"]{--swc-tint:#38d27c}
.root[data-kind="error"]{--swc-tint:#ff5f5f}

/* cửa hé ra (xoay quanh bản lề bên trái) khi máy đã mở khóa sau khi giặt xong */
.cavity{position:absolute;inset:3.2%;border-radius:50%;overflow:hidden;opacity:0;transition:opacity .5s .1s;
  background:radial-gradient(circle at 50% 56%,#1b2433 0,#0b1018 52%,#04060a 100%);
  /* gioăng cao su quanh miệng lồng + bóng đổ chiều sâu */
  box-shadow:inset 0 0 0 2.4cqi #262f3e,inset 0 0 0 3.1cqi #11161f,inset 0 0 9cqi 3cqi rgba(0,0,0,.9)}
.cavity::before{content:"";position:absolute;inset:4.6cqi;border-radius:50%;opacity:.55;
  background:radial-gradient(circle,rgba(255,255,255,.13) 0 .55cqi,transparent .75cqi) 0 0/3.1cqi 3.1cqi;
  -webkit-mask:radial-gradient(circle,#000 30%,transparent 72%);mask:radial-gradient(circle,#000 30%,transparent 72%)}
.cavity::after{content:"";position:absolute;inset:0;border-radius:50%;
  background:radial-gradient(circle at 36% 30%,rgba(255,255,255,.09),transparent 46%)}
.cav-clothes{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .6s .5s}
.root[data-door="open"] .cavity{opacity:1}
.root[data-door="open"] .cav-clothes{opacity:1}
/* cửa xoay quanh bản lề bên trái, mở gần vuông góc hướng về phía người xem; mép tự do to hơn nhờ phối cảnh */
.door{position:absolute;inset:0;transform-origin:0 50%;transition:transform 1.3s cubic-bezier(.3,.9,.35,1)}
.door::after{content:"";position:absolute;inset:0;border-radius:50%;pointer-events:none;opacity:0;transition:opacity 1.3s;
  background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(0,0,0,.05) 70%,rgba(255,255,255,.12))}
.root[data-door="open"] .door{transform:rotateY(-78deg);filter:drop-shadow(10px 0 14px rgba(0,0,0,.55))}
.root[data-door="open"] .door::after{opacity:1}

/* giảm chuyển động: tắt toàn bộ animation/transition, kể cả ::before/::after; chữ dài chỉ cắt bằng dấu … */
@media (prefers-reduced-motion:reduce){
  .root *,.root *::before,.root *::after{animation:none!important;transition:none!important}
  .marq.scroll{text-overflow:ellipsis}
  .marq.scroll .mi{display:inline}
}
`;

/* ------------------------------- Card ------------------------------- */

const setText = (el, text) => {
  if (el && el.textContent !== text) el.textContent = text;
};
const setIcon = (el, icon) => {
  if (el && el.getAttribute("icon") !== icon) el.setAttribute("icon", icon);
};

class SamsungWasherCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig(hass) {
    return buildStubConfig(hass);
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._config = null;
    this._refs = null;
    this._zones = {};
    this._press = null;
    this._holdTimer = null;
    this._tapTimer = null;
    this._tapZone = null;
    this._lastUpdated = null;
    this._stage = null; // bước hiện tại của dải Giặt/Xả/Vắt/Xong (chỉ tiến trong 1 chu trình)
    this._segs = [];
    this._segKey = null;
    this._leds = [];
    this._knobShown = null; // vị trí núm đang hiển thị (để quét LED khi đổi chương trình)
    this._knobTimers = [];
    this._knobIdx = DEFAULT_KNOB; // giữ vị trí cuối khi chương trình tạm thời không đọc được
    this._ro = null;
    this._fitRaf = 0;
    this._tiltOn = false;
    this._tiltRaf = 0;
    this._tiltRoot = null;
    this._tcur = [0, 0];
    this._ttar = [0, 0];
    this._rec = [null, null]; // điểm chuyển giai đoạn quan sát được trong chu trình này
    this._prevStage = null;
    this._cuts = [0.45, 0.75];
    this._cutsKey = null;
    this._lastPhase = null; // giai đoạn gần nhất khi đang chạy (giữ lại khi tạm dừng)
  }

  connectedCallback() {
    if (this._ro && this._refs) this._ro.observe(this._refs.root);
    this._queueFit();
    this._startTilt();
  }

  disconnectedCallback() {
    this._clearTimers();
    this._knobTimers.forEach(clearTimeout);
    this._knobTimers = [];
    this._stopTilt();
    this._ro?.disconnect();
    cancelAnimationFrame(this._fitRaf);
    this._fitRaf = 0;
  }

  /* ---------------- cấu hình ---------------- */

  setConfig(config) {
    validateConfig(config);
    this._config = {
      name: "Washing Machine",
      area: "",
      default_total_minutes: 60,
      appearance: "dark", // "dark" = kính tối như thiết kế, "auto" = theo theme HA
      background_image: `${ASSET_DIR}room.webp`,
      drum_image: `${ASSET_DIR}drum.webp`, // ảnh kính cửa lồng giặt (thiếu file -> kính CSS)
      show_controls: true, // false = ẩn hàng nút Pause/Stop/Start
      tilt_effect: true, // ánh phản chiếu kính nghiêng theo cảm biến thiết bị / con trỏ chuột
      language: "auto", // auto | vi | en
      motor_ratio: 20.5, // tốc độ động cơ / tốc độ lồng (16378 ÷ 800 rpm ≈ 20.5). Đặt 1 để hiện rpm động cơ thô
      // motor_max_rpm: (không đặt) = tự theo tốc độ vắt đã chọn × motor_ratio
      ...config,
    };
    this._entityIds = ENTITY_KEYS.map((k) => config[k]).filter(Boolean); // cache cho _shouldUpdate
    this._statusMap = normalizeMap(config.status_map);
    this._programMap = normalizeMap(config.program_map);
    this._phaseMap = normalizeMap(config.phase_map);
    this._cutsKey = STORAGE_PREFIX + config.cycle_status + ":cuts";
    this._cuts = loadCuts(this._cutsKey);
    this._rec = [null, null];
    this._prevStage = null;
    this._programKeys = Object.keys(this._programMap);
    this._tracker = new CycleTracker(
      STORAGE_PREFIX + config.cycle_status,
      Number(this._config.default_total_minutes),
      safeStorage()
    );
    this._zones = Object.fromEntries(ZONES.map((z) => [z, this._zoneConfig(z)]));
    this._buildDom();
    this._render();
  }

  /** Cấu hình hành động cho 1 vùng, hoặc null nếu vùng không có action (=disabled). */
  _zoneConfig(zone) {
    const c = this._config;
    const prefix = zone === "card" ? "" : `${zone}_`;
    const entity = c[ZONE_DEFAULT_ENTITY[zone]] || (zone === "settings" ? c.remaining_time : undefined) || undefined;
    const cfg = { entity };
    let any = false;
    for (const g of GESTURES) {
      let action = c[`${prefix}${g}_action`];
      if (action === undefined && g === "tap" && entity) action = { action: "more-info" };
      if (action && action.action && action.action !== "none") {
        cfg[`${g}_action`] = action;
        any = true;
      }
    }
    return any ? cfg : null;
  }

  getCardSize() {
    return 7;
  }

  getGridOptions() {
    return { columns: 12, rows: 7, min_columns: 6, min_rows: 6 };
  }

  /* ---------------- cập nhật dữ liệu ---------------- */

  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    if (this._config && this._shouldUpdate(prev, hass)) this._render();
  }

  get hass() {
    return this._hass;
  }

  /** Chỉ render khi entity của card đổi (hoặc locale/registry để tính khu vực, giờ). */
  _shouldUpdate(prev, next) {
    if (!prev) return true;
    if (prev.locale !== next.locale || prev.config?.time_zone !== next.config?.time_zone) return true;
    if (!this._config.area && (prev.areas !== next.areas || prev.entities !== next.entities || prev.devices !== next.devices)) {
      return true;
    }
    return this._entityIds.some((id) => {
      const a = prev.states[id];
      const b = next.states[id];
      return a !== b && (!a || !b || a.state !== b.state || a.last_updated !== b.last_updated || a.attributes !== b.attributes);
    });
  }

  _render() {
    if (this._refs) this._patch(this._computeView());
  }

  _resolveArea() {
    const h = this._hass;
    try {
      const ent = h?.entities?.[this._config.cycle_status];
      const areaId = ent?.area_id || (ent?.device_id && h.devices?.[ent.device_id]?.area_id);
      return (areaId && h.areas?.[areaId]?.name) || "";
    } catch (_) {
      return "";
    }
  }

  /** Mọi phép tính nằm ở đây (không nằm trong _patch). Trả về object thuần. */
  _computeView() {
    const hass = this._hass;
    const c = this._config;
    if (!hass) return { loading: true };

    const t = I18N[pickLang(c, hass)];
    const lang = t === I18N.vi ? "vi" : "en";
    const state = (key) => (c[key] ? hass.states[c[key]] : undefined);
    const isOn = (key) => state(key)?.state === "on";

    // ---- trạng thái chu trình (trang_thai_giat) ----
    const cycle = state("cycle_status");
    const cycleOk = !isUnavailable(cycle);
    let status = cycleOk ? resolveStatus(cycle.state, this._statusMap) : { label: NO_VALUE, kind: "unavailable" };
    const foldedCycle = cycleOk ? foldKey(cycle.state) : "";
    if (cycleOk && this._statusMap[foldedCycle] === undefined && DEFAULT_STATUS_MAP[foldedCycle] && (lang === "en" || DEFAULT_STATUS_MAP[foldedCycle].label)) {
      status = { ...status, label: t.kinds[status.kind] ?? status.label };
    }
    // Sensor giai đoạn (run_status) đáng tin hơn khi sensor chu trình trả giá trị lạ/nghỉ trong lúc máy đang giặt
    const phS = state("phase");
    if (!isUnavailable(phS)) {
      const ps = resolveStatus(phS.state, this._statusMap);
      const cyc = status.kind;
      const adopt =
        (ps.kind === "running" && ["unknown", "unavailable", "idle", "off", "finished"].includes(cyc)) ||
        (["finished", "idle"].includes(ps.kind) && ["unknown", "unavailable"].includes(cyc));
      if (adopt) status = { label: t.kinds[ps.kind], kind: ps.kind };
    }
    const panelOff = state("panel_on")?.state === "off";
    if (panelOff && (status.kind === "unknown" || status.kind === "unavailable")) status = { label: t.kinds.off, kind: "off" };
    const kind = status.kind;
    const running = kind === "running";
    const paused = kind === "paused";

    // ---- giai đoạn (giai_doan): chỉ có nghĩa khi đang chạy; tạm dừng thì giữ giai đoạn cuối ----
    let phase = null;
    if (running) {
      const ph = state("phase");
      if (!isUnavailable(ph) && !isPhaseEcho(ph.state)) {
        phase = resolvePhase(ph.state, this._phaseMap);
        const f = foldKey(ph.state);
        if (this._phaseMap[f] === undefined && PHASE_ID[f]) phase.label = t.phases[phase.id];
        else if (lang === "vi" && this._phaseMap[f] === undefined && PHASE_LABEL_VI[f]) phase.label = PHASE_LABEL_VI[f];
      } else {
        phase = { id: "generic", label: status.label, icon: PHASE_ICON.generic };
      }
      if (isOn("door_unlock_wait") && phase.id !== "unlock") {
        phase = { id: "unlock", label: t.phases.unlock, icon: PHASE_ICON.unlock };
      }
      this._lastPhase = phase;
    } else if (paused) {
      phase = this._lastPhase;
    } else {
      this._lastPhase = null;
    }

    // ---- dải giai đoạn Giặt → Xả → Vắt → Xong (chỉ tiến, không lùi trong 1 chu trình) ----
    let stage = null;
    if (kind === "finished") {
      stage = 4;
      this._stage = null;
    } else if (running || paused) {
      const st = phase ? STAGE_OF[phase.id] : null;
      this._stage = Math.max(this._stage ?? 0, st ?? 0);
      stage = this._stage;
    } else {
      this._stage = null;
    }

    const uart = state("uart_link_active");
    const online = cycleOk && (!c.uart_link_active || uart?.state === "on");
    const active = online && (running || paused);

    // ---- thời gian: thoi_gian_con_lai (số phút) ưu tiên, rồi thoi_gian_hien_thi ("0:29"); "3h" = hẹn giờ ----
    const displayed = state("displayed_time");
    const timeSources = [state("remaining_time"), displayed].filter((s) => !isUnavailable(s));
    const remaining = timeSources.reduce((acc, s) => acc ?? parseMinutes(s.state), null);
    const delayHours = remaining == null && !isUnavailable(displayed) ? parseDelayHours(displayed.state) : null;
    const sinceChange = cycleOk ? Date.now() - Date.parse(cycle.last_changed) : NaN;
    const total = cycleOk ? this._tracker.update(kind, remaining, sinceChange) : this._tracker.total;

    // Vòng đếm ngược: đầy lúc bắt đầu, vơi dần; hoàn tất = vòng đầy màu xanh
    let fraction = 0;
    if (kind === "finished") fraction = 1;
    else if (remaining != null && !["idle", "error", "unavailable", "off"].includes(kind)) {
      fraction = clamp(remaining / Math.max(total, remaining, 1), 0, 1);
    }
    const remainRaw =
      remaining != null ? formatRemaining(remaining) : delayHours != null ? { value: String(delayHours), unit: "h" } : { value: NO_VALUE, unit: "min" };
    const remain = { value: remainRaw.value, unit: remainRaw.unit === "min" ? t.min : remainRaw.unit };
    const remainLabel = kind === "finished" ? status.label : delayHours != null ? t.delay : t.remaining;

    if (timeSources.length) this._lastUpdated = new Date(timeSources[0].last_updated);

    // ---- tốc độ động cơ (toc_do_dong_co) ----
    let rpm = null;
    const motor = state("motor_speed");
    if (active && !isUnavailable(motor)) {
      const n = Number(String(motor.state).replace(",", "."));
      if (Number.isFinite(n) && n > 0) rpm = n;
    }
    // Động cơ quay nhanh hơn lồng ~motor_ratio lần: 16378 rpm động cơ ≈ 800 rpm lồng
    const ratio = Number(c.motor_ratio) > 0 ? Number(c.motor_ratio) : 20.5;
    const drumRpm = rpm ? rpm / ratio : null;
    // Vòng tốc độ đầy khi đạt tốc độ vắt đã chọn (không chọn được thì lấy 1400 rpm)
    const spinTarget = Number(String(state("spin_selection")?.state ?? "").match(/\d+/)?.[0]);
    const maxMotor = Number(c.motor_max_rpm) > 0 ? Number(c.motor_max_rpm) : (spinTarget >= 100 ? spinTarget : 1400) * ratio;

    // ---- biểu tượng / nhãn trên màn hình LCD ----
    const style = KIND_STYLE[kind] || KIND_STYLE.unknown;
    let statusIcon = status.icon || style.icon;
    let statusColor = status.color || style.color;
    if (running && phase) {
      statusIcon = status.icon || phase.icon;
      statusColor = status.color || (phase.id === "unlock" ? "var(--warning-color)" : "var(--swc-accent)");
    }

    let program = { show: !!c.program_indicator, label: NO_VALUE, image: "" };
    const prog = state("program_indicator");
    if (program.show && !isUnavailable(prog)) {
      const pkey = foldKey(prog.state);
      const entry = this._programMap[pkey];
      const o = typeof entry === "string" ? { label: entry } : entry || {};
      const viName = lang === "vi" && entry === undefined ? PROGRAM_VI[pkey] : undefined;
      program = { ...program, label: o.label ?? viName ?? prog.state, image: o.image ?? "" };
    }

    const sel = (key, fmt) => {
      if (!c[key]) return null;
      const s = state(key);
      return isUnavailable(s) ? NO_VALUE : fmt(s.state);
    };

    // ---- thanh tiến trình Giặt / Xả / Vắt: độ dài mỗi đoạn học từ chu trình trước ----
    const p01 = kind === "finished" ? 1 : remaining != null ? clamp(1 - fraction, 0, 1) : null;
    if ((running || paused) && stage != null && p01 != null) {
      const prev = this._prevStage;
      if (prev != null && stage > prev) {
        for (let i = prev; i < Math.min(stage, 2); i++) if (this._rec[i] == null) this._rec[i] = p01;
      }
      this._prevStage = stage;
    } else if (kind === "finished") {
      const [ra, rb] = this._rec;
      if (ra != null && rb != null && ra > 0.05 && rb > ra + 0.05 && rb < 0.95) {
        this._cuts = [ra, rb];
        try {
          safeStorage()?.setItem(this._cutsKey, JSON.stringify(this._cuts));
        } catch (_) {
          /* bỏ qua */
        }
      }
      this._rec = [null, null];
      this._prevStage = null;
    } else {
      this._rec = [null, null];
      this._prevStage = null;
    }
    let bar = null;
    if (online && p01 != null && (running || paused || kind === "finished")) {
      const [c1, c2] = this._cuts;
      const widths = [c1, c2 - c1, 1 - c2];
      const starts = [0, c1, c2];
      const fills = widths.map((w, i) => (kind === "finished" || stage > i ? 1 : stage < i ? 0 : clamp((p01 - starts[i]) / w, 0.04, 1)));
      bar = { widths, fills, stage, p: p01, done: kind === "finished" };
    }

    // ---- cửa hé ra khi đã mở khóa sau khi giặt xong ----
    const doorSt = c.door_lock_indicator ? state("door_lock_indicator") : null;
    const doorAjar = kind === "finished" && !!doorSt && !isUnavailable(doorSt) && ["off", "open", "opened", "unlocked", "dang mo", "mo", "da mo khoa"].includes(foldKey(doorSt.state));

    // ---- 3 bong bóng ----
    const tiles = {
      rinse: sel("rinse_selection", (x) => formatRinse(x, t.rinseUnit)),
      spin: sel("spin_selection", formatSpin),
      temp: sel("temperature_selection", formatTemp),
    };

    // ---- biểu tượng trên LCD: sáng / mờ theo trạng thái ----
    let door = null;
    if (c.door_lock_indicator) {
      const s = state("door_lock_indicator");
      const waiting = isOn("door_unlock_wait") || phase?.id === "unlock";
      if (isUnavailable(s)) door = { text: NO_VALUE, icon: "mdi:lock-outline", s: "off" };
      else if (waiting) door = { text: t.doorWaiting, icon: "mdi:lock-clock", s: "warn" };
      else if (DOOR_LOCKED.has(foldKey(s.state))) door = { text: t.doorLocked, icon: "mdi:lock", s: "ok" };
      else if (DOOR_CLOSED.has(foldKey(s.state))) {
        // "closed" = cửa đóng (chưa chắc đã khóa): đang chạy coi như khóa, nghỉ thì chỉ báo đã đóng
        door = active || running || paused ? { text: t.doorLocked, icon: "mdi:lock", s: "ok" } : { text: t.doorClosed, icon: "mdi:door-closed", s: "off" };
      } else if (DOOR_OPEN.has(foldKey(s.state))) door = { text: t.doorOpen, icon: "mdi:door-open", s: "off" };
      else door = { text: t.doorUnlocked, icon: "mdi:lock-open-variant", s: "off" };
    }
    let child = null;
    if (c.child_lock_entity) {
      const s = state("child_lock_entity");
      const on = !!s && (s.state === "on" || s.state === "locked");
      child = { text: `${t.childLock}: ${isUnavailable(s) ? NO_VALUE : on ? t.on : t.off}`, s: on ? "on" : "off" };
    }
    const flag = (key, text) => (c[key] ? { text: `${text}: ${isOn(key) ? t.on : t.off}`, s: isOn(key) ? "on" : "off" } : null);
    let option = null;
    if (c.option_selection) {
      const s = state("option_selection");
      if (!isUnavailable(s) && !["", "khong", "khong ro", "none", "no", "off"].includes(foldText(s.state))) option = { text: String(s.state) };
    }

    // ---- núm xoay: đúng 14 vị trí thật của máy; không đọc/nhận ra được thì giữ nguyên vị trí cuối (mặc định Giặt hàng ngày) ----
    if (c.program_indicator && !isUnavailable(prog)) {
      const k = knobIndex(prog.state, program.label);
      if (k >= 0) this._knobIdx = k;
    }
    const knobPos = this._knobIdx;

    // ---- LED 7 đoạn H:MM + giờ dự kiến xong ----
    const segMin = remaining != null ? remaining : delayHours != null ? delayHours * 60 : kind === "finished" ? 0 : null;
    const segM = segMin == null ? null : Math.min(Math.round(segMin), 599);
    const seg = segM == null ? ["-", "-", "-"] : [String(Math.floor(segM / 60)), String(Math.floor((segM % 60) / 10)), String(segM % 10)];
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    let eta = "";
    if (online && delayHours != null) eta = cap(t.delay);
    else if (online && running && remaining != null) eta = t.doneAt(formatClock(new Date(Date.now() + remaining * 60000), hass));

    // ---- dòng tóm tắt: chương trình · nhiệt độ · tốc độ vắt ----
    const summaryParts = [
      program.show ? program.label : null,
      tiles.temp ? tiles.temp.replace(/ °C$/, "°") : null,
      tiles.spin,
    ].filter((x) => x && x !== NO_VALUE);
    const summary = summaryParts.length ? summaryParts.join(" · ") : NO_VALUE;

    return {
      loading: false,
      t,
      name: c.name,
      area: c.area || this._resolveArea(),
      kind,
      phase: phase?.id ?? "none",
      active,
      paused,
      online,
      panelOff,
      delay: delayHours != null,
      bar,
      doorAjar,
      soak: !!(c.bubble_soak && isOn("bubble_soak")),
      mainLabel: running && phase ? phase.label : status.label,
      statusIcon,
      statusColor,
      remain,
      remainLabel,
      fraction,
      motor: rpm ? (ratio === 1 ? `${Math.round(rpm)} rpm` : `≈ ${Math.round(drumRpm)} rpm`) : null,
      motorTitle: rpm ? `${t.motor}: ${Math.round(rpm)} rpm` : "",
      motorFraction: rpm ? clamp(rpm / maxMotor, 0, 1) : 0,
      rotation: rotationPeriod(drumRpm),
      updated: this._lastUpdated ? formatClock(this._lastUpdated, hass) : NO_VALUE,
      program,
      tiles,
      seg,
      eta,
      summary,
      steps: STEP_KEYS.map((_, i) => (stage == null ? "off" : stage > i ? "done" : stage === i ? "on" : "off")),
      knobPos,
      icons: { door, child, soak: flag("bubble_soak", t.soak), iron: flag("easy_iron", t.iron) },
      option,
      showControls: c.show_controls !== false,
      missing: ENTITY_KEYS.filter((k) => c[k] && !hass.states[c[k]]).map((k) => c[k]),
    };
  }

  /* ---------------- DOM ---------------- */

  _buildDom() {
    this._clearTimers();
    this._stopTilt();
    const c = this._config;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>${TEMPLATE}`;
    this._refs = {};
    this.shadowRoot.querySelectorAll("[data-ref]").forEach((el) => (this._refs[el.dataset.ref] = el));
    const r = this._refs;

    // Ảnh kính cửa: tải xong mới chèn, lỗi thì giữ kính vẽ bằng CSS
    this._segs = [...this.shadowRoot.querySelectorAll("[data-digit]")].map((g) => [...g.querySelectorAll(".sg")]);
    this._segKey = null;
    this._leds = [...this.shadowRoot.querySelectorAll(".kled")];
    this._knobShown = null;
    if (typeof ResizeObserver !== "undefined") {
      this._ro?.disconnect();
      this._ro = new ResizeObserver(() => this._queueFit());
      this._ro.observe(r.root);
    }

    this._loadImage(c.drum_image, "drum-img", (img) => {
      r.glass.querySelector(".drum-svg")?.remove(); // có ảnh thật thì bỏ mâm lồng SVG
      r.glass.prepend(img);
    });

    r.root.dataset.appearance = c.appearance === "auto" ? "auto" : "dark";
    if (c.background_image) r.root.style.setProperty("--swc-bg-image", cssUrl(c.background_image));
    const accent = accentCss(c.accent_color);
    if (accent) r.root.style.setProperty("--swc-accent", accent);

    this._applyZones();
    this._bindGestures();
    this._startTilt();
  }

  _loadImage(src, className, onLoad) {
    if (!src) return;
    const img = new Image();
    img.className = className;
    img.alt = "";
    img.addEventListener("load", () => onLoad(img));
    img.src = src;
  }

  _applyZones() {
    const root = this._refs.root;
    root.classList.toggle("card-actionable", !!this._zones.card);
    root.querySelectorAll("[data-zone]").forEach((el) => {
      const on = !!this._zones[el.dataset.zone];
      el.classList.toggle("actionable", on);
      el.tabIndex = on ? 0 : -1;
      if (on) el.setAttribute("role", "button");
      else el.removeAttribute("role");
      if (el.tagName === "BUTTON") el.setAttribute("aria-disabled", String(!on));
    });
  }

  /** Chỉ ghi DOM từ view đã tính, không tính toán gì thêm. */
  _patch(v) {
    const r = this._refs;
    r.root.classList.toggle("loading", !!v.loading);
    if (v.loading) return;
    const t = v.t;

    // thuộc tính điều khiển toàn bộ hiệu ứng CSS
    const d = r.root.dataset;
    d.kind = v.kind;
    d.phase = v.phase;
    d.online = String(v.online);
    d.active = String(v.active);
    d.paused = String(v.paused);
    d.panel = v.panelOff ? "off" : "on";
    d.soak = String(v.soak);
    d.delay = String(v.delay);
    d.door = v.doorAjar ? "open" : "closed";
    if (v.rotation) r.root.style.setProperty("--swc-rot", `${v.rotation.toFixed(2)}s`);
    else r.root.style.removeProperty("--swc-rot");

    setText(r.name, v.name);
    setText(r.area, v.area);
    r.areaWrap.hidden = !v.area;
    setText(r.updLabel, t.updated);
    setText(r.updated, v.updated);
    setText(r.online, v.online ? t.online : t.offline);

    // vòng đếm ngược + vòng tốc độ động cơ
    r.arc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - v.fraction));
    r.arc.style.opacity = v.fraction > 0.005 ? "1" : "0";
    r.motorArc.style.strokeDashoffset = String(MOTOR_CIRCUMFERENCE * (1 - v.motorFraction));
    setText(r.remainNum, v.remain.value);
    setText(r.remainUnit, v.remain.unit);
    setText(r.remainLabel, v.remainLabel);
    r.ring.setAttribute("aria-label", `${v.remain.value} ${v.remain.unit} ${v.remainLabel}`);
    r.motorChip.hidden = v.motor === null;
    r.motorChip.title = v.motorTitle;
    if (v.motor !== null) setText(r.motorVal, v.motor);

    // màn hình LCD
    setIcon(r.statusIcon, v.statusIcon);
    r.statusIcon.style.color = v.statusColor;
    setText(r.statusLabel, v.mainLabel);
    this._setSeg(v.seg);
    r.seg7.setAttribute("aria-label", `${v.remain.value} ${v.remain.unit}`);
    setText(r.summary, v.summary);
    setText(r.eta, v.eta);
    r.eta.hidden = !v.eta;
    r.progImg.hidden = !v.program.image;
    if (v.program.image && r.progImg.getAttribute("src") !== v.program.image) r.progImg.src = v.program.image;
    STEP_KEYS.forEach((k, i) => {
      r[`st_${k}`].dataset.s = v.steps[i];
      setText(r[`stl_${k}`], t.steps[i]);
    });
    r.knob.style.setProperty("--swc-knob", `${KNOB_PROGRAMS[v.knobPos].angle}deg`);
    this._moveKnob(v.knobPos);

    // 3 bong bóng
    [["rinse", "tileRinse", "valRinse", "subRinse", t.rinse], ["spin", "tileSpin", "valSpin", "subSpin", t.spin], ["temp", "tileTemp", "valTemp", "subTemp", t.temp]].forEach(
      ([k, orb, val, sub, title]) => {
        const value = v.tiles[k];
        r[orb].hidden = value === null;
        if (value === null) return;
        r[orb].title = title;
        const [main, unit] = splitValue(value);
        setText(r[val], main);
        setText(r[sub], unit);
        r[sub].hidden = !unit;
      }
    );

    // hàng icon nhỏ trên LCD (sáng/mờ) + chip tùy chọn ở chân card
    const { door, child, soak, iron } = v.icons;
    [[r.doorPart, door], [r.childPart, child], [r.soakPart, soak], [r.ironPart, iron]].forEach(([part, data]) => {
      part.hidden = !data;
      if (!data) return;
      part.dataset.s = data.s;
      part.title = data.text;
    });
    if (door) setIcon(r.doorIcon, door.icon);
    r.icons.hidden = ![door, child, soak, iron].some(Boolean);
    r.optPart.hidden = !v.option;
    if (v.option) setText(r.optText, v.option.text);
    r.chips.hidden = !v.option;

    // tiến trình ngay trên dải giai đoạn: mỗi đường nối là một đoạn, độ dài theo thời gian thật của đoạn đó
    const bar = v.bar;
    for (let i = 0; i < 3; i++) {
      const w = bar ? bar.widths[i] : 1 / 3;
      r[`ln_${i}`].style.flex = `${(w * 3).toFixed(3)} 1 0`;
      r[`lf_${i}`].style.width = bar ? `${(bar.fills[i] * 100).toFixed(1)}%` : "0%";
      const here = !!bar && !bar.done && bar.stage === i;
      r[`ln_${i}`].classList.toggle("run", here);
      if (here) r[`ld_${i}`].style.left = `${(bar.fills[i] * 100).toFixed(1)}%`;
    }
    r.steps.setAttribute("aria-valuenow", bar ? String(Math.round(bar.p * 100)) : "0");

    r.controls.hidden = !v.showControls;
    r.foot.hidden = r.chips.hidden && r.controls.hidden;
    [["btnPause", t.pause], ["btnStop", t.stop], ["btnStart", t.start]].forEach(([ref, label]) => {
      r[ref].setAttribute("aria-label", label);
      r[ref].title = label;
    });

    this._queueFit();
    r.warn.hidden = v.missing.length === 0;
    setText(r.warn, v.missing.length ? `${t.notFound}: ${v.missing.join(", ")}` : "");
  }

  /* ---------------- hiệu ứng nghiêng: cảm biến thiết bị (điện thoại) hoặc con trỏ chuột ---------------- */

  _startTilt() {
    if (this._tiltOn || !this._refs || !this.isConnected || this._config?.tilt_effect === false) return;
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    } catch (_) {
      /* bỏ qua */
    }
    this._tiltOn = true;
    const root = this._refs.root;
    this._tiltRoot = root;
    this._lastReal = 0; // lần cuối nhận tín hiệu thật (cảm biến / ngón tay / chuột)
    this._vis = true;
    this._asked = false;

    // Cảm biến chỉ có trong ngữ cảnh bảo mật (https). Trên http trình duyệt điện thoại sẽ không gửi sự kiện nào.
    if (!window.isSecureContext) {
      console.info("[samsung-washer-card] Cảm biến nghiêng cần HTTPS; đang dùng hiệu ứng tự lắc nhẹ + kéo ngón tay thay thế.");
    }

    const real = (tx, ty) => {
      this._lastReal = Date.now();
      this._setTilt(tx, ty);
    };
    this._onOri = (e) => {
      if (e.gamma == null || e.beta == null) return;
      const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      const g = e.gamma, b = e.beta;
      if (ang === 90 || ang === -270) real(clamp(b / 28, -1, 1), clamp((-g - 50) / 28, -1, 1));
      else if (ang === 270 || ang === -90) real(clamp(-b / 28, -1, 1), clamp((g - 50) / 28, -1, 1));
      else real(clamp(g / 28, -1, 1), clamp((b - 50) / 28, -1, 1));
    };
    // Con trỏ chuột, hoặc ngón tay kéo trên card (điện thoại không có cảm biến cũng thấy hiệu ứng)
    this._onMove = (e) => {
      const rc = root.getBoundingClientRect();
      if (!rc.width || !rc.height) return;
      real(clamp(((e.clientX - rc.left) / rc.width - 0.5) * 2, -1, 1), clamp(((e.clientY - rc.top) / rc.height - 0.5) * 2, -1, 1));
    };
    this._onLeave = () => real(0, 0);
    // iOS chỉ cấp quyền cảm biến sau một thao tác chạm: xin ngay lần chạm đầu tiên
    this._onAsk = () => {
      if (this._asked) return;
      this._asked = true;
      try {
        const D = window.DeviceOrientationEvent;
        if (D && typeof D.requestPermission === "function") D.requestPermission().catch(() => {});
      } catch (_) {
        /* bỏ qua */
      }
    };
    window.addEventListener("deviceorientation", this._onOri, { passive: true });
    window.addEventListener("deviceorientationabsolute", this._onOri, { passive: true });
    root.addEventListener("pointermove", this._onMove, { passive: true });
    root.addEventListener("pointerup", this._onLeave, { passive: true });
    root.addEventListener("pointerleave", this._onLeave);
    root.addEventListener("touchend", this._onAsk, { passive: true });
    root.addEventListener("click", this._onAsk, { passive: true });

    // Không có tín hiệu thật trong 3 giây: tự lắc nhẹ (15 khung/giây, dừng khi card ngoài màn hình hoặc tab ẩn)
    if (typeof IntersectionObserver !== "undefined") {
      this._io = new IntersectionObserver((en) => (this._vis = en.some((x) => x.isIntersecting)));
      this._io.observe(root);
    }
    this._swayT = setInterval(() => {
      if (document.hidden || !this._vis || Date.now() - this._lastReal < 3000) return;
      const t = Date.now() / 1000;
      this._setTilt(Math.sin(t * 0.55) * 0.6, Math.cos(t * 0.37) * 0.45);
    }, 66);
  }

  _stopTilt() {
    if (!this._tiltOn) return;
    this._tiltOn = false;
    window.removeEventListener("deviceorientation", this._onOri);
    window.removeEventListener("deviceorientationabsolute", this._onOri);
    const root = this._tiltRoot;
    if (root) {
      root.removeEventListener("pointermove", this._onMove);
      root.removeEventListener("pointerup", this._onLeave);
      root.removeEventListener("pointerleave", this._onLeave);
      root.removeEventListener("touchend", this._onAsk);
      root.removeEventListener("click", this._onAsk);
    }
    this._io?.disconnect();
    this._io = null;
    clearInterval(this._swayT);
    this._swayT = 0;
    cancelAnimationFrame(this._tiltRaf);
    this._tiltRaf = 0;
  }

  _setTilt(tx, ty) {
    this._ttar = [tx, ty];
    if (!this._tiltRaf) this._tiltRaf = requestAnimationFrame((t) => this._tiltStep(t));
  }

  /** Làm mượt theo thời gian thật (hằng số ~70ms, nên điện thoại yếu giật khung hình vẫn bắt kịp); chỉ ghi transform, không đụng bố cục/gradient. */
  _tiltStep(now = performance.now()) {
    this._tiltRaf = 0;
    const dt = this._tLast ? Math.min(now - this._tLast, 100) : 16;
    this._tLast = now;
    const k = 1 - Math.exp(-dt / 70);
    const [cx, cy] = this._tcur;
    const [tx, ty] = this._ttar;
    const nx = cx + (tx - cx) * k;
    const ny = cy + (ty - cy) * k;
    this._tcur = [nx, ny];
    const r = this._refs;
    if (!r) return;
    r.glint.style.transform = `translate3d(${(nx * 24).toFixed(2)}%,${(ny * 20).toFixed(2)}%,0)`;
    r.rim.style.transform = `rotate(${(nx * 50).toFixed(2)}deg)`;
    r.kgloss.style.transform = `translate3d(${(nx * 16).toFixed(2)}%,${(ny * 12).toFixed(2)}%,0)`;
    if (Math.abs(tx - nx) > 0.003 || Math.abs(ty - ny) > 0.003) this._tiltRaf = requestAnimationFrame((t) => this._tiltStep(t));
    else this._tLast = 0;
  }

  /** Đổi chương trình: các LED giữa vị trí cũ và mới lần lượt lóe lên như núm quay qua từng nấc, rồi đèn đích sáng hẳn. */
  _moveKnob(idx) {
    const prev = this._knobShown;
    if (prev === idx && this._knobSweeping) return; // đang quét: cập nhật cảm biến khác không được cắt ngang
    this._knobShown = idx;
    this._knobSweeping = false;
    this._knobTimers.forEach(clearTimeout);
    this._knobTimers = [];
    const leds = this._leds;
    const setOn = (k) => leds.forEach((el, i) => el.classList.toggle("on", i === k));
    let reduced = false;
    try {
      reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      /* bỏ qua */
    }
    if (prev == null || prev === idx || reduced) {
      leds.forEach((el) => el.classList.remove("trail"));
      setOn(idx);
      return;
    }
    const step = idx > prev ? 1 : -1;
    const knob = this._refs.knob;
    knob.classList.remove("turn");
    void knob.offsetWidth;
    knob.classList.add("turn");
    setOn(-1);
    this._knobSweeping = true;
    let n = 0;
    for (let i = prev; i !== idx + step; i += step, n++) {
      const el = leds[i];
      const t = n * 55;
      this._knobTimers.push(setTimeout(() => el.classList.add("trail"), t));
      this._knobTimers.push(setTimeout(() => el.classList.remove("trail"), t + 240));
    }
    this._knobTimers.push(
      setTimeout(() => {
        this._knobSweeping = false;
        setOn(idx);
      }, n * 55 + 60)
    );
  }

  /** Bật/tắt các đoạn LED 7 đoạn theo 3 ký tự ["0","3","7"]; "-" = chỉ sáng đoạn giữa. */
  _setSeg(vals) {
    const key = vals.join("");
    if (this._segKey === key) return;
    this._segKey = key;
    this._segs.forEach((polys, i) => {
      const on = vals[i] === "-" ? "g" : SEG_DIGIT[vals[i]] ?? "g";
      polys.forEach((p) => p.classList.toggle("on", on.includes(p.dataset.seg)));
    });
  }

  _queueFit() {
    if (this._fitRaf || !this._refs) return;
    this._fitRaf = requestAnimationFrame(() => {
      this._fitRaf = 0;
      this._fitMarquee();
    });
  }

  /** Chữ dài hơn khung thì tự chạy qua lại; vừa khung thì đứng yên. Chỉ đo lại khi chữ/độ rộng đổi. */
  _fitMarquee() {
    const r = this._refs;
    if (!r) return;
    for (const box of [r.statusMarq, r.sumMarq]) {
      const key = `${box.textContent}|${box.clientWidth}`;
      if (box._fitKey === key) continue;
      box._fitKey = key;
      box.classList.remove("scroll");
      const over = box.scrollWidth - box.clientWidth;
      if (over > 1) {
        box.style.setProperty("--marq-d", `-${over + 8}px`);
        box.style.setProperty("--marq-t", `${clamp((over + 8) / 12, 5, 30).toFixed(1)}s`);
        box.classList.add("scroll");
      }
    }
  }

  /* ---------------- tap / hold / double-tap ---------------- */

  _clearTimers() {
    clearTimeout(this._holdTimer);
    clearTimeout(this._tapTimer);
    this._holdTimer = this._tapTimer = null;
    this._press = null;
    this._tapZone = null;
  }

  _zoneAt(e) {
    for (const el of e.composedPath()) {
      if (el === this._refs.root) break;
      if (el.dataset && el.dataset.zone) return el.dataset.zone;
    }
    return "card";
  }

  _bindGestures() {
    const root = this._refs.root;
    const cancel = () => {
      clearTimeout(this._holdTimer);
      this._press = null;
    };

    root.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      const zone = this._zoneAt(e);
      const press = { zone, x: e.clientX, y: e.clientY, held: false };
      this._press = press;
      if (this._zones[zone]?.hold_action) {
        this._holdTimer = setTimeout(() => {
          if (this._press === press) {
            press.held = true;
            this._fire(zone, "hold");
          }
        }, HOLD_MS);
      }
    });
    root.addEventListener("pointermove", (e) => {
      const p = this._press;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancel();
    });
    root.addEventListener("pointerup", (e) => {
      clearTimeout(this._holdTimer);
      const p = this._press;
      this._press = null;
      if (!p || p.held || p.zone !== this._zoneAt(e)) return;
      this._registerTap(p.zone);
    });
    root.addEventListener("pointercancel", cancel);
    root.addEventListener("pointerleave", cancel);
    root.addEventListener("contextmenu", (e) => {
      if (this._zones[this._zoneAt(e)]?.hold_action) e.preventDefault();
    });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const zone = this._zoneAt(e);
      if (zone === "card" || !this._zones[zone]) return;
      e.preventDefault();
      this._fire(zone, "tap");
    });
  }

  _registerTap(zone) {
    const cfg = this._zones[zone];
    if (!cfg) return;
    if (!cfg.double_tap_action) return this._fire(zone, "tap");
    if (this._tapTimer && this._tapZone === zone) {
      clearTimeout(this._tapTimer);
      this._tapTimer = null;
      return this._fire(zone, "double_tap");
    }
    this._tapZone = zone;
    this._tapTimer = setTimeout(() => {
      this._tapTimer = null;
      this._fire(zone, "tap");
    }, DOUBLE_TAP_MS);
  }

  /** Dùng sự kiện chuẩn "hass-action" của HA (giống handleAction): HA tự xử lý more-info/navigate/perform-action... */
  _fire(zone, gesture) {
    const cfg = this._zones[zone];
    if (!cfg || !cfg[`${gesture}_action`]) return;
    const ev = new Event("hass-action", { bubbles: true, composed: true });
    ev.detail = { config: cfg, action: gesture };
    this.dispatchEvent(ev);
  }
}

/* ------------------------------ Visual editor ------------------------------ */

const FIELD_LABELS = {
  cycle_status: "Cycle status (bắt buộc)",
  displayed_time: "Displayed time (cần ít nhất 1 trong 2 loại thời gian)",
  remaining_time: "Remaining time (ưu tiên nếu có)",
  program_indicator: "Program indicator",
  rinse_selection: "Rinse selection",
  spin_selection: "Spin selection",
  temperature_selection: "Temperature selection",
  door_lock_indicator: "Door lock indicator",
  uart_link_active: "UART link active (chấm Online)",
  phase: "Giai đoạn (nạp nước, giặt, xả, vắt...)",
  motor_speed: "Tốc độ động cơ (rpm)",
  door_unlock_wait: "Đang chờ mở khóa",
  bubble_soak: "Ngâm bong bóng",
  easy_iron: "Dễ ủi",
  option_selection: "Tùy chọn (giặt sơ / giặt kỹ / xả thêm)",
  panel_on: "Bảng điều khiển bật",
  language: "Ngôn ngữ card",
  motor_ratio: "Tỉ số động cơ / lồng (16378 ÷ 800 ≈ 20,5; đặt 1 = hiện rpm động cơ)",
  motor_max_rpm: "rpm động cơ ứng với vòng đầy (trống = theo tốc độ vắt)",
  child_lock_entity: "Child lock entity",
  name: "Tên",
  area: "Khu vực (để trống = tự lấy từ HA)",
  drum_image: "Ảnh kính cửa lồng giặt (/local/...)",
  show_controls: "Hiện nút Pause / Stop / Start",
  tilt_effect: "Ánh phản chiếu kính nghiêng theo thiết bị / chuột",
  background_image: "Ảnh nền (/local/...)",
  accent_color: "Màu nhấn",
  appearance: "Giao diện (dark / auto)",
  default_total_minutes: "Tổng thời gian mặc định (phút)",
};
const GESTURE_LABELS = { tap: "Tap action", hold: "Hold action", double_tap: "Double tap action" };
const ZONE_LABELS = {
  card: "Toàn card",
  settings: "Nút cài đặt",
  program: "Ô Program",
  door: "Door Locked",
  child_lock: "Child Lock",
  rinse: "Ô Rinse",
  spin: "Ô Spin",
  temp: "Ô Temp",
  pause: "Nút Pause",
  stop: "Nút Stop",
  start: "Nút Start / Resume",
};

const entityField = (name, domain, required = false) => ({ name, required, selector: { entity: { domain } } });

function buildEditorSchema() {
  const actions = ZONES.map((zone) => ({
    type: "expandable",
    name: "",
    title: `Hành động: ${ZONE_LABELS[zone]}`,
    schema: GESTURES.map((g) => ({
      name: `${zone === "card" ? "" : `${zone}_`}${g}_action`,
      selector: { ui_action: {} },
    })),
  }));
  return [
    entityField("cycle_status", "sensor", true),
    entityField("remaining_time", "sensor"),
    entityField("displayed_time", "sensor"),
    entityField("program_indicator", "sensor"),
    entityField("rinse_selection", "sensor"),
    entityField("spin_selection", "sensor"),
    entityField("temperature_selection", "sensor"),
    entityField("door_lock_indicator", "binary_sensor"),
    entityField("uart_link_active", "binary_sensor"),
    entityField("child_lock_entity", ["binary_sensor", "switch", "lock", "input_boolean"]),
    entityField("phase", "sensor"),
    entityField("motor_speed", "sensor"),
    entityField("door_unlock_wait", "binary_sensor"),
    entityField("bubble_soak", "binary_sensor"),
    entityField("easy_iron", "binary_sensor"),
    entityField("option_selection", "sensor"),
    entityField("panel_on", "binary_sensor"),
    { name: "", type: "grid", schema: [{ name: "name", selector: { text: {} } }, { name: "area", selector: { text: {} } }] },
    { name: "drum_image", selector: { text: {} } },
    { name: "show_controls", selector: { boolean: {} } },
    { name: "tilt_effect", selector: { boolean: {} } },
    { name: "background_image", selector: { text: {} } },
    { name: "appearance", selector: { select: { mode: "dropdown", options: [{ value: "dark", label: "Dark (giống thiết kế)" }, { value: "auto", label: "Auto (theo theme HA)" }] } } },
    { name: "language", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Tự động theo HA" }, { value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }] } } },
    { name: "motor_ratio", selector: { number: { min: 1, max: 40, step: 0.1, mode: "box" } } },
    { name: "motor_max_rpm", selector: { number: { min: 1000, max: 40000, step: 500, mode: "box" } } },
    { name: "accent_color", selector: { color_rgb: {} } },
    { name: "default_total_minutes", selector: { number: { min: 10, max: 360, step: 5, mode: "box" } } },
    ...actions,
  ];
}

const ABOUT_CSS = `
  .swc-about{text-align:center;padding:12px 14px 8px;font-size:11px;color:var(--secondary-text-color);line-height:1.7}
  .swc-about strong{color:var(--primary-color)}
  .swc-link{color:var(--primary-color);text-decoration:none;font-weight:600}
  .swc-link:hover{text-decoration:underline}
  .swc-coffee{display:inline-flex;align-items:center;gap:5px;margin-top:6px;padding:5px 12px;border-radius:20px;text-decoration:none;font-size:11px;font-weight:700;background:linear-gradient(135deg,rgba(255,180,0,.18),rgba(255,120,0,.12));border:1px solid rgba(255,160,0,.45);color:#ffb830;box-shadow:0 2px 8px rgba(255,150,0,.15);transition:all .2s}
  .swc-coffee:hover{background:linear-gradient(135deg,rgba(255,180,0,.32),rgba(255,120,0,.22));border-color:rgba(255,160,0,.75);transform:translateY(-1px)}
`;

class SamsungWasherCardEditor extends HTMLElement {
  constructor() {
    super();
    this._config = {};
    this._hass = null;
    this._form = null;
  }

  connectedCallback() {
    this._ensureForm();
    this._preload();
  }

  setConfig(config) {
    this._config = config;
    this._sync();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  /** Nạp sẵn entity picker/selector của HA nếu chưa có (không bắt buộc, lỗi thì bỏ qua). */
  async _preload() {
    try {
      if (customElements.get("ha-entity-picker") || !window.loadCardHelpers) return;
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: "entities", entities: [] });
      await card?.constructor?.getConfigElement?.();
    } catch (_) {
      /* ha-form tự nạp selector khi cần */
    }
  }

  _ensureForm() {
    if (this._form) return;
    const about = document.createElement("div");
    about.className = "swc-about";
    about.innerHTML = `<style>${ABOUT_CSS}</style>
      🧺 <strong>Samsung Washer Card v${CARD_VERSION}</strong> — Máy giặt Samsung<br/>
      Thiết kế bởi <strong>@${AUTHOR}</strong> 🇻🇳 ·
      <a class="swc-link" href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub</a><br/>
      <a class="swc-coffee" href="${PAYPAL_URL}" target="_blank" rel="noopener">☕ Mời mình ly cà phê</a>`;
    this.append(about);
    const form = document.createElement("ha-form");
    form.schema = buildEditorSchema();
    form.computeLabel = (s) => {
      if (FIELD_LABELS[s.name]) return FIELD_LABELS[s.name];
      const m = /(?:^|_)(double_tap|tap|hold)_action$/.exec(s.name || "");
      return m ? GESTURE_LABELS[m[1]] : s.name;
    };
    form.addEventListener("value-changed", (e) => this._onChange(e));
    this._form = form;
    this.append(form);
    this._sync();
  }

  _sync() {
    if (!this._form) return;
    this._form.hass = this._hass;
    this._form.data = this._config;
  }

  _onChange(ev) {
    ev.stopPropagation();
    const config = { ...ev.detail.value };
    Object.keys(config).forEach((k) => {
      if (config[k] === "" || config[k] === undefined || config[k] === null) delete config[k];
    });
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

/* ------------------------------ Đăng ký ------------------------------ */

if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, SamsungWasherCard);
if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, SamsungWasherCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: "Samsung Washer Card",
    description: "Máy giặt Samsung (ESPHome UART): LCD, núm xoay, lồng giặt hoạt hình theo giai đoạn, khóa cửa.",
    preview: false,
    documentationURL: GITHUB_URL,
  });
}

console.info(
  `%c SAMSUNG-WASHER-CARD %c v${CARD_VERSION} `,
  "color:white;background:#03a9f4;font-weight:700;border-radius:3px 0 0 3px",
  "color:#03a9f4;background:transparent;font-weight:700"
);
