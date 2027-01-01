import { CONFIG } from './config.js';
import staticMenuData from './data/menu.json';
import deliveryData from './data/delivery.json';

const logoImg = '/images/logo.webp';
let menuData = staticMenuData;

// State management
let currentCategory = menuData.categories?.[0]?.id || 'american-pizzas';
let searchQuery = '';
let searchActive = false;
let activeQuickFilter = 'all'; // 'all' | 'featured' | 'heart' | 'veggie'
let orderTray = (() => {
  try {
    const parsed = JSON.parse(localStorage.getItem('atish_order_tray') || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
})();
let activeAnatomyLayer = 3;
let selectedNeighborhoodId = 'darrous';
let deferredInstallPrompt = null;

// Convert numbers to Persian digits
export function toPersianDigits(num) {
  if (num === null || num === undefined) return '';
  const farsiDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return num.toString().replace(/\d/g, (x) => farsiDigits[parseInt(x, 10)]);
}

// Persian text normalization for robust instant search
export function normalizePersianText(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[آأإ]/g, 'ا')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ة]/g, 'ه')
    .replace(/[\u200c\s]+/g, ' ')
    .trim();
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[m]);
}

// Total items in tray
function getTrayTotalCount() {
  return Object.values(orderTray).reduce((acc, count) => acc + count, 0);
}

// Format price in Tomans with Persian digits
function formatPrice(price) {
  if (price === null || price === undefined || price === '' || isNaN(price)) return '';
  const num = Number(price);
  if (num === 0) return 'رایگان';
  return `${toPersianDigits(num.toLocaleString('en-US'))} تومان`;
}

// Total price in tray
function getTrayTotalPrice() {
  return Object.entries(orderTray).reduce((acc, [id, count]) => {
    const item = getTrayItemDetails(id);
    return acc + (item && item.price ? Number(item.price) * count : 0);
  }, 0);
}

// Save tray to storage
function saveTray(changedKey = null) {
  try {
    localStorage.setItem('atish_order_tray', JSON.stringify(orderTray));
  } catch {}
  updateTrayUI(changedKey);
}

// =========================================================================
// YEARLY SEASONAL THEME ENGINE (Asia/Tehran)
// - Feb 13 – Feb 18: Valentine's & Sepandarmazgan (Velvet Rose-Gold & Heart Pizza)
// - Mar 14 – Apr 4:  Nowruz Theme (1 wk before + 14 days + day after 14th)
// - Dec 20 – Dec 21: Yalda Night Theme (شب یلدا - Ruby Pomegranate & Gold)
// - Dec 25 – Dec 30: Classic Christmas Theme (کریسمس)
// - Dec 31 – Jan 2:  New Year's Eve & New Year Gala Theme (جشن سال نو میلادی)
// =========================================================================
function getChristmasSeasonState() {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const themeOverride = params?.get('theme')?.toLowerCase();

  let year, month, day;
  let isChristmasWindow = false;
  let isYalda = false;
  let isNowruz = false;
  let isValentine = false;
  let nowruzIntro = 'goldfish'; // 'goldfish' | 'coin'

  // Use native Temporal PlainMonthDay/PlainDate when available (no timezone drift)
  if (typeof Temporal !== 'undefined' && Temporal.Now && Temporal.PlainMonthDay && Temporal.PlainDate) {
    const today = Temporal.Now.zonedDateTimeISO('Asia/Tehran').toPlainDate();
    year = today.year;
    month = today.month;
    day = today.day;

    const seasonStart = Temporal.PlainMonthDay.from({ month: 12, day: 25, calendar: 'iso8601' })
      .toPlainDate({ year });
    const seasonEnd = Temporal.PlainMonthDay.from({ month: 1, day: 2, calendar: 'iso8601' })
      .toPlainDate({ year });

    isChristmasWindow =
      Temporal.PlainDate.compare(today, seasonStart) >= 0 ||
      Temporal.PlainDate.compare(today, seasonEnd) <= 0;
  } else {
    // Lightweight fallback for browsers without native Temporal (e.g. Safari)
    const isoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date());
    [year, month, day] = isoDate.split('-').map(Number);
    isChristmasWindow = (month === 12 && day >= 25) || (month === 1 && day <= 2);
  }

  // Feb 13 – Feb 18: Valentine's Day (Feb 14) & Iranian Day of Love / Sepandarmazgan (Feb 18)
  if (month === 2 && day >= 13 && day <= 18) {
    isValentine = true;
  }

  // Mar 14 – Apr 4: Nowruz (1 week before + all 14 days + day after 14th)
  if ((month === 3 && day >= 14) || (month === 4 && day <= 4)) {
    isNowruz = true;
  }

  // Dec 20–21: Yalda Night (2 days)
  if (month === 12 && (day === 20 || day === 21)) {
    isYalda = true;
  }

  let isActive = isChristmasWindow && !isYalda && !isNowruz && !isValentine;

  // Keep localhost in the clean default Atish theme unless ?theme=christmas is explicitly requested
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (isLocalHost && !themeOverride) {
    isActive = false;
  }

  if (themeOverride === 'valentine' || themeOverride === 'love') {
    isValentine = true;
    isNowruz = false;
    isYalda = false;
    isActive = false;
  } else if (themeOverride === 'nowruz' || themeOverride === 'nowruz-fish') {
    isValentine = false;
    isNowruz = true;
    isYalda = false;
    isActive = false;
    nowruzIntro = 'goldfish';
  } else if (themeOverride === 'nowruz-coin') {
    isValentine = false;
    isNowruz = true;
    isYalda = false;
    isActive = false;
    nowruzIntro = 'coin';
  } else if (themeOverride === 'yalda') {
    isValentine = false;
    isNowruz = false;
    isYalda = true;
    isActive = false;
    month = 12;
    day = 21;
  } else if (themeOverride === 'yalda20') {
    isValentine = false;
    isNowruz = false;
    isYalda = true;
    isActive = false;
    month = 12;
    day = 20;
  } else if (themeOverride === 'christmas') {
    isValentine = false;
    isNowruz = false;
    isYalda = false;
    isActive = true;
  } else if (themeOverride === 'newyear' || themeOverride === 'nye') {
    isValentine = false;
    isNowruz = false;
    isYalda = false;
    isActive = true;
  } else if (themeOverride === 'default' || themeOverride === 'none' || themeOverride === 'off') {
    isValentine = false;
    isNowruz = false;
    isYalda = false;
    isActive = false;
  } else if (themeOverride === 'normal') {
    isValentine = false;
    isNowruz = false;
    isYalda = false;
    isActive = false;
  }

  // Calculate festive header/hero subtitle
  let countdownText = 'جشنواره زمستانی و کریسمس آتیش';
  let yaldaGreeting = '🍉 یلدا مبارک! بلندترین شب سال با طعم داغ آتیش 🔥';
  const isPreNowruz = isNowruz && month === 3 && day >= 14 && day < 20;
  const nowruzGreeting = isPreNowruz
    ? '🌸 پیشاپیش نوروزتان پیروز · بوی بهار در آتیش ✨'
    : '🌸 نوروزتان پیروز · بهار گرم و خوش‌طعم با آتیش ✨';
  const valentineGreeting = '❤️ ولنتاین و سپندارمذگان مبارک · عشق و پیتزا قلبی در آتیش ✨';

  if (isValentine) {
    countdownText = valentineGreeting;
  } else if (isNowruz) {
    countdownText = nowruzGreeting;
  } else if (isYalda) {
    yaldaGreeting = day === 20
      ? '🍉 پیشاپیش یلداتون مبارک · فردا بلندترین شب ساله!'
      : '🍉 یلدا مبارک! بلندترین شب سال با طعم داغ آتیش 🔥';
    countdownText = yaldaGreeting;
  } else if (isActive) {
    const todayUtc = Date.UTC(year, month - 1, day);
    if ((month === 11 && day >= 22) || (month === 12 && day < 25)) {
      const xmasUtc = Date.UTC(year, 11, 25);
      const daysLeft = Math.max(0, Math.round((xmasUtc - todayUtc) / 86400000));
      countdownText = `تا کریسمس ${toPersianDigits(daysLeft)} روز مانده`;
    } else if (month === 12 && day === 25) {
      countdownText = 'کریسمس مبارک! با طعم گرم آتیش';
    } else if (month === 12 && day > 25) {
      const newYearUtc = Date.UTC(year + 1, 0, 1);
      const daysLeft = Math.max(1, Math.round((newYearUtc - todayUtc) / 86400000));
      countdownText = `تا سال نو میلادی ${toPersianDigits(daysLeft)} روز مانده`;
    } else if (month === 1 && day <= 2) {
      const endUtc = Date.UTC(year, 0, 2);
      const daysLeft = Math.max(0, Math.round((endUtc - todayUtc) / 86400000));
      countdownText = daysLeft === 0
        ? 'سال نو میلادی مبارک! آخرین روز جشن سال نو'
        : `سال نو میلادی مبارک · ${toPersianDigits(daysLeft)} روز تا پایان جشن`;
    }
  }

  const isChristmasOnlyPreview = themeOverride === 'christmas';
  const isNewYearPreview = themeOverride === 'newyear' || themeOverride === 'nye';
  const isNewYearEve =
    !isChristmasOnlyPreview &&
    (isNewYearPreview || (isActive && ((month === 12 && day === 31) || (month === 1 && day <= 2))));
  const isNewYearStarted =
    !isChristmasOnlyPreview &&
    (themeOverride === 'newyear' || (isActive && month === 1 && day <= 2));
  const targetNewYear = month === 1 ? year : year + 1;

  return {
    isActive,
    isNewYearEve,
    isNewYearStarted,
    targetNewYear,
    isYalda,
    isNowruz,
    isValentine,
    nowruzIntro,
    year,
    month,
    day,
    countdownText,
    yaldaGreeting,
    nowruzGreeting,
    valentineGreeting
  };
}

let christmasState = getChristmasSeasonState();

function renderValentineTopTrim() {
  return `
    <div class="yalda-top-trim" aria-hidden="true">
      <svg class="yalda-trim-svg" viewBox="0 0 1200 10" preserveAspectRatio="none">
        <defs>
          <linearGradient id="val-violet-ribbon" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#9333ea" stop-opacity="0"/>
            <stop offset="22%" stop-color="#a855f7" stop-opacity="0.9"/>
            <stop offset="50%" stop-color="#f472b6" stop-opacity="0.98"/>
            <stop offset="78%" stop-color="#ec4899" stop-opacity="0.9"/>
            <stop offset="100%" stop-color="#9333ea" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M0 3 Q300 9 600 3 T1200 3" fill="none" stroke="url(#val-violet-ribbon)" stroke-width="2"/>
      </svg>
    </div>
  `;
}

function renderNowruzTopTrim() {
  const tiles = [80, 230, 380, 530, 680, 830, 980, 1130];
  return `
    <div class="yalda-top-trim" aria-hidden="true">
      <svg class="yalda-trim-svg" viewBox="0 0 1200 12" preserveAspectRatio="none">
        <defs>
          <linearGradient id="nowruz-teal-line" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#14b8a6" stop-opacity="0"/>
            <stop offset="20%" stop-color="#14b8a6" stop-opacity="0.9"/>
            <stop offset="50%" stop-color="#fbbf24" stop-opacity="0.95"/>
            <stop offset="80%" stop-color="#f472b6" stop-opacity="0.85"/>
            <stop offset="100%" stop-color="#14b8a6" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="0" y1="2" x2="1200" y2="2" stroke="url(#nowruz-teal-line)" stroke-width="1.6"/>
        <line x1="60" y1="6" x2="1140" y2="6" stroke="url(#nowruz-teal-line)" stroke-width="0.65" stroke-dasharray="5 9" opacity="0.72"/>
        ${tiles.map((x, idx) => `
          <g class="yalda-trim-star ${idx % 2 === 0 ? 'xmas-bulb-a' : 'xmas-bulb-b'}" transform="translate(${x} 6)">
            <rect x="-3" y="-3" width="6" height="6" rx="1" transform="rotate(45)" fill="${idx % 3 === 0 ? '#2dd4bf' : idx % 3 === 1 ? '#fde047' : '#f9a8d4'}"/>
          </g>
        `).join('')}
      </svg>
    </div>
  `;
}

function renderYaldaTopTrim() {
  const stars = [75, 225, 375, 525, 675, 825, 975, 1125];
  return `
    <div class="yalda-top-trim" aria-hidden="true">
      <svg class="yalda-trim-svg" viewBox="0 0 1200 12" preserveAspectRatio="none">
        <defs>
          <linearGradient id="yalda-gold-line" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#be123c" stop-opacity="0"/>
            <stop offset="18%" stop-color="#e11d48" stop-opacity="0.85"/>
            <stop offset="50%" stop-color="#fbbf24" stop-opacity="0.95"/>
            <stop offset="82%" stop-color="#e11d48" stop-opacity="0.85"/>
            <stop offset="100%" stop-color="#be123c" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <!-- Luxury double Persian filigree hairline -->
        <line x1="0" y1="2" x2="1200" y2="2" stroke="url(#yalda-gold-line)" stroke-width="1.6"/>
        <line x1="60" y1="6" x2="1140" y2="6" stroke="url(#yalda-gold-line)" stroke-width="0.65" stroke-dasharray="6 8" opacity="0.7"/>
        <!-- Subtle Persian 4-point diamond stars along the trim -->
        ${stars.map((x, idx) => `
          <g class="yalda-trim-star ${idx % 2 === 0 ? 'xmas-bulb-a' : 'xmas-bulb-b'}" transform="translate(${x} 6)">
            <path d="M0 -4.5 L1.3 -1.3 L4.5 0 L1.3 1.3 L0 4.5 L-1.3 1.3 L-4.5 0 L-1.3 -1.3 Z" fill="${idx % 2 === 0 ? '#fde047' : '#f43f5e'}"/>
          </g>
        `).join('')}
      </svg>
    </div>
  `;
}

const SANTA_HAT_SVG = `
  <svg viewBox="0 0 64 52" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M10 38 C16 14, 38 6, 54 16 C48 16, 44 22, 46 30 C36 28, 22 31, 10 38 Z" fill="#dc2626"/>
    <path d="M18 35 C23 18, 38 11, 50 16 C42 14, 30 20, 24 34 Z" fill="#ef4444" opacity="0.65"/>
    <rect x="6" y="34" width="44" height="11" rx="5.5" fill="#f8fafc"/>
    <circle cx="55" cy="18" r="6" fill="#ffffff"/>
  </svg>
`;

function renderChristmasLightsGarland() {
  const bulbs = [
    { x: 40, y: 12, color: '#ef4444', cls: 'xmas-bulb-a' },
    { x: 110, y: 14, color: '#fbbf24', cls: 'xmas-bulb-b' },
    { x: 185, y: 11, color: '#22c55e', cls: 'xmas-bulb-c' },
    { x: 260, y: 14, color: '#f97316', cls: 'xmas-bulb-a' },
    { x: 340, y: 11, color: '#ef4444', cls: 'xmas-bulb-b' },
    { x: 420, y: 14, color: '#fde047', cls: 'xmas-bulb-c' },
    { x: 500, y: 11, color: '#22c55e', cls: 'xmas-bulb-a' },
    { x: 580, y: 14, color: '#ef4444', cls: 'xmas-bulb-b' },
    { x: 660, y: 11, color: '#fbbf24', cls: 'xmas-bulb-c' },
    { x: 740, y: 14, color: '#22c55e', cls: 'xmas-bulb-a' },
    { x: 820, y: 11, color: '#ef4444', cls: 'xmas-bulb-b' },
    { x: 900, y: 14, color: '#fde047', cls: 'xmas-bulb-c' },
    { x: 980, y: 11, color: '#22c55e', cls: 'xmas-bulb-a' },
    { x: 1060, y: 14, color: '#ef4444', cls: 'xmas-bulb-b' },
    { x: 1140, y: 11, color: '#fbbf24', cls: 'xmas-bulb-c' }
  ];

  return `
    <div class="xmas-lights-bar" aria-hidden="true">
      <svg class="xmas-lights-svg" viewBox="0 0 1200 18" preserveAspectRatio="none">
        <path d="M0 3 Q75 14 150 4 T300 4 T450 4 T600 4 T750 4 T900 4 T1050 4 T1200 4" fill="none" stroke="rgba(161,161,170,0.42)" stroke-width="1.4"/>
        ${bulbs.map(b => `
          <g class="xmas-bulb ${b.cls}">
            <circle cx="${b.x}" cy="${b.y}" r="5.5" fill="${b.color}" opacity="0.22"/>
            <circle cx="${b.x}" cy="${b.y}" r="2.8" fill="${b.color}"/>
            <circle cx="${b.x - 0.7}" cy="${b.y - 0.8}" r="0.9" fill="#ffffff" opacity="0.85"/>
          </g>
        `).join('')}
      </svg>
    </div>
  `;
}

function initChristmasEffects() {
  const root = document.documentElement;
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  // Valentine's & Sepandarmazgan Theme (Feb 13 – Feb 18): Velvet Rose-Gold & Midnight Romance
  if (christmasState.isValentine) {
    root.classList.remove('theme-christmas', 'theme-nye', 'theme-yalda', 'theme-nowruz');
    root.classList.add('theme-valentine');
    document.getElementById('xmas-snow-layer')?.remove();
    document.getElementById('yalda-ambient-layer')?.remove();
    document.getElementById('nowruz-ambient-layer')?.remove();
    if (themeMeta) themeMeta.setAttribute('content', '#12060c');

    if (!document.getElementById('valentine-ambient-layer')) {
      const layer = document.createElement('div');
      layer.id = 'valentine-ambient-layer';
      layer.className = 'valentine-ambient-layer';
      layer.setAttribute('aria-hidden', 'true');

      const HEART_SVG = `<svg viewBox="0 0 24 22" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
      const PETAL_SVG = `<svg viewBox="0 0 18 22" fill="currentColor"><path d="M9 1C13.8 4.4 16.2 10.2 14.2 16C12.6 19.6 9 21 9 21C9 21 5.4 19.6 3.8 16C1.8 10.2 4.2 4.4 9 1Z"/></svg>`;

      const isMobile = window.innerWidth < 640;
      const count = isMobile ? 24 : 38;
      const frag = document.createDocumentFragment();

      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        const mod = i % 5;
        let kind = 'glint';
        if (mod === 0 || mod === 3) kind = 'heart';
        else if (mod === 1) kind = 'petal';

        el.className = `valentine-particle val-${kind}`;
        const x = ((i * 61.8034 + 6) % 96) + 2;
        const dur = kind === 'heart' ? 12 + (i % 5) * 2.2 : 10 + (i % 6) * 2.0;
        const delay = -((i * 1.41) % dur);
        const drift = (i % 2 === 0 ? 1 : -1) * (16 + (i % 5) * 7);
        const rot = (i % 2 === 0 ? 1 : -1) * (85 + (i % 4) * 50);

        let size, alpha;
        if (kind === 'heart') {
          size = 10 + (i % 4) * 2.2;
          alpha = 0.56 + (i % 3) * 0.14;
          el.innerHTML = HEART_SVG;
        } else if (kind === 'petal') {
          size = 9 + (i % 4) * 2;
          alpha = 0.52 + (i % 3) * 0.14;
          el.innerHTML = PETAL_SVG;
        } else {
          size = 3.2 + (i % 4) * 1.1;
          alpha = 0.44 + (i % 3) * 0.15;
        }

        el.style.setProperty('--x', `${x.toFixed(2)}%`);
        el.style.setProperty('--size', `${size.toFixed(1)}px`);
        el.style.setProperty('--dur', `${dur.toFixed(1)}s`);
        el.style.setProperty('--delay', `${delay.toFixed(2)}s`);
        el.style.setProperty('--drift', `${drift}px`);
        el.style.setProperty('--rot', `${rot}deg`);
        el.style.setProperty('--alpha', `${alpha.toFixed(2)}`);
        frag.appendChild(el);
      }
      layer.appendChild(frag);
      document.body.appendChild(layer);
    }
    return;
  }

  root.classList.remove('theme-valentine');
  document.getElementById('valentine-ambient-layer')?.remove();

  // Nowruz Theme (Mar 20 – Apr 2): Persian Turquoise & Spring Blossom Gold
  if (christmasState.isNowruz) {
    root.classList.remove('theme-christmas', 'theme-nye', 'theme-yalda');
    root.classList.add('theme-nowruz');
    document.getElementById('xmas-snow-layer')?.remove();
    document.getElementById('yalda-ambient-layer')?.remove();
    if (themeMeta) themeMeta.setAttribute('content', '#061417');

    if (!document.getElementById('nowruz-ambient-layer')) {
      const layer = document.createElement('div');
      layer.id = 'nowruz-ambient-layer';
      layer.className = 'nowruz-ambient-layer';
      layer.setAttribute('aria-hidden', 'true');

      const BLOSSOM_SVG = `<svg viewBox="0 0 24 24" fill="none"><g fill="currentColor"><ellipse cx="12" cy="5.5" rx="3.1" ry="4.6"/><ellipse cx="18.2" cy="10" rx="3.1" ry="4.6" transform="rotate(72 18.2 10)"/><ellipse cx="15.8" cy="17.2" rx="3.1" ry="4.6" transform="rotate(144 15.8 17.2)"/><ellipse cx="8.2" cy="17.2" rx="3.1" ry="4.6" transform="rotate(-144 8.2 17.2)"/><ellipse cx="5.8" cy="10" rx="3.1" ry="4.6" transform="rotate(-72 5.8 10)"/></g><circle cx="12" cy="12" r="2.3" fill="#fde047"/></svg>`;
      const PETAL_SVG = `<svg viewBox="0 0 18 22" fill="none"><path d="M9 1C13.5 4.5 16 10 14 16C12.5 19.5 9 21 9 21C9 21 5.5 19.5 4 16C2 10 4.5 4.5 9 1Z" fill="currentColor"/></svg>`;

      const isMobile = window.innerWidth < 640;
      const count = isMobile ? 24 : 38;
      const frag = document.createDocumentFragment();

      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        const mod = i % 5;
        let kind = 'mote';
        if (mod === 0) kind = 'blossom';
        else if (mod === 1 || mod === 3) kind = 'petal';

        el.className = `nowruz-particle nowruz-${kind}`;
        const x = ((i * 61.8034 + 5) % 96) + 2;
        const dur = kind === 'blossom' ? 13 + (i % 5) * 2.2 : 11 + (i % 6) * 2.0;
        const delay = -((i * 1.49) % dur);
        const drift = (i % 2 === 0 ? 1 : -1) * (18 + (i % 5) * 8);
        const rot = (i % 2 === 0 ? 1 : -1) * (110 + (i % 4) * 60);

        let size, alpha;
        if (kind === 'blossom') {
          size = 12 + (i % 4) * 2.2;
          alpha = 0.62 + (i % 3) * 0.12;
          el.innerHTML = BLOSSOM_SVG;
        } else if (kind === 'petal') {
          size = 8 + (i % 4) * 1.8;
          alpha = 0.54 + (i % 3) * 0.14;
          el.innerHTML = PETAL_SVG;
        } else {
          size = 3.4 + (i % 4) * 1.1;
          alpha = 0.45 + (i % 3) * 0.15;
        }

        el.style.setProperty('--x', `${x.toFixed(2)}%`);
        el.style.setProperty('--size', `${size.toFixed(1)}px`);
        el.style.setProperty('--dur', `${dur.toFixed(1)}s`);
        el.style.setProperty('--delay', `${delay.toFixed(2)}s`);
        el.style.setProperty('--drift', `${drift}px`);
        el.style.setProperty('--rot', `${rot}deg`);
        el.style.setProperty('--alpha', `${alpha.toFixed(2)}`);
        frag.appendChild(el);
      }
      layer.appendChild(frag);
      document.body.appendChild(layer);
    }
    return;
  }

  root.classList.remove('theme-nowruz');
  document.getElementById('nowruz-ambient-layer')?.remove();

  // Yalda Night Theme (Dec 20-21): Ruby Pomegranate & Candlelight Gold
  if (christmasState.isYalda) {
    root.classList.remove('theme-christmas', 'theme-nye');
    root.classList.add('theme-yalda');
    document.getElementById('xmas-snow-layer')?.remove();
    if (themeMeta) themeMeta.setAttribute('content', '#14080c');

    if (!document.getElementById('yalda-ambient-layer')) {
      const layer = document.createElement('div');
      layer.id = 'yalda-ambient-layer';
      layer.className = 'yalda-ambient-layer';
      layer.setAttribute('aria-hidden', 'true');

      const SEED_SVG = `<svg viewBox="0 0 18 22" fill="none"><path d="M9 1C9 1 16.5 9.2 16.5 14.2C16.5 18.4 13.1 21 9 21C4.9 21 1.5 18.4 1.5 14.2C1.5 9.2 9 1 9 1Z" fill="currentColor"/><ellipse cx="6.8" cy="12.5" rx="1.8" ry="3.2" transform="rotate(-16 6.8 12.5)" fill="#fecdd3" opacity="0.58"/></svg>`;
      const SPARK_SVG = `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 0L11.7 8.3L20 10L11.7 11.7L10 20L8.3 11.7L0 10L8.3 8.3Z"/></svg>`;

      const isMobile = window.innerWidth < 640;
      const count = isMobile ? 26 : 42;
      const frag = document.createDocumentFragment();

      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        const mod = i % 5;
        let kind = 'ember';
        if (mod === 0 || mod === 2) kind = 'seed';
        else if (mod === 1) kind = 'spark';

        el.className = `yalda-particle yalda-${kind}`;
        const x = ((i * 61.8034 + 9) % 96) + 2;
        const dur = kind === 'seed' ? 12 + (i % 5) * 2.2 : 10 + (i % 6) * 2.0;
        const delay = -((i * 1.43) % dur);
        const drift = (i % 2 === 0 ? 1 : -1) * (14 + (i % 5) * 7);
        const rot = (i % 2 === 0 ? 1 : -1) * (90 + (i % 4) * 55);

        let size, alpha;
        if (kind === 'seed') {
          size = 9 + (i % 4) * 2;
          alpha = 0.62 + (i % 3) * 0.12;
          el.innerHTML = SEED_SVG;
        } else if (kind === 'spark') {
          size = 7 + (i % 4) * 1.6;
          alpha = 0.56 + (i % 3) * 0.14;
          el.innerHTML = SPARK_SVG;
        } else {
          size = 3.2 + (i % 4) * 1.1;
          alpha = 0.42 + (i % 3) * 0.15;
        }

        el.style.setProperty('--x', `${x.toFixed(2)}%`);
        el.style.setProperty('--size', `${size.toFixed(1)}px`);
        el.style.setProperty('--dur', `${dur.toFixed(1)}s`);
        el.style.setProperty('--delay', `${delay.toFixed(2)}s`);
        el.style.setProperty('--drift', `${drift}px`);
        el.style.setProperty('--rot', `${rot}deg`);
        el.style.setProperty('--alpha', `${alpha.toFixed(2)}`);
        frag.appendChild(el);
      }
      layer.appendChild(frag);
      document.body.appendChild(layer);
    }
    return;
  }

  root.classList.remove('theme-yalda');
  document.getElementById('yalda-ambient-layer')?.remove();

  if (!christmasState.isActive) {
    root.classList.remove('theme-christmas', 'theme-nye');
    document.getElementById('xmas-snow-layer')?.remove();
    if (themeMeta) themeMeta.setAttribute('content', '#0e0e10');
    return;
  }

  root.classList.add('theme-christmas');
  root.classList.toggle('theme-nye', Boolean(christmasState.isNewYearEve));
  if (themeMeta) themeMeta.setAttribute('content', christmasState.isNewYearEve ? '#120b0e' : '#0d1311');

  // Inject lightweight GPU-composited multi-shape snowfall layer (strictly behind cards)
  if (!document.getElementById('xmas-snow-layer')) {
    const snowLayer = document.createElement('div');
    snowLayer.id = 'xmas-snow-layer';
    snowLayer.className = 'xmas-snow-layer';
    snowLayer.setAttribute('aria-hidden', 'true');

    // Crisp vector snow crystals, 4-point frost glints, and diagonal frost flecks
    const FLAKE_SVGS = {
      crystal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.5 9.5L7 12l-2.5 2.5M19.5 9.5L17 12l2.5 2.5"/></svg>`,
      star: `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 0L11.6 8.4L20 10L11.6 11.6L10 20L8.4 11.6L0 10L8.4 8.4Z"/></svg>`,
      cross: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg>`
    };

    const isMobile = window.innerWidth < 640;
    const flakesCount = isMobile ? 34 : 56;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < flakesCount; i++) {
      const flake = document.createElement('span');
      const mod = i % 10;
      let kind = 'dot';
      if (mod === 0 || mod === 4) kind = 'crystal';
      else if (mod === 2 || mod === 7) kind = 'star';
      else if (mod === 5) kind = 'cross';

      const isNyeGala = Boolean(christmasState.isNewYearEve);
      const isNear = isNyeGala && i % 5 === 0 && kind !== 'dot';
      const isGoldSpark = isNyeGala && kind === 'star' && i % 4 === 2;
      flake.className = `xmas-snowflake xmas-flake-${kind}${isNear ? ' xmas-flake-near' : ''}${isGoldSpark ? ' xmas-flake-gold' : ''}`;

      // Golden-ratio horizontal scatter for natural, non-repeating spread
      const x = ((i * 61.8034 + 7) % 98) + 1;
      const baseDur =
        kind === 'dot'
          ? 13 + (i % 7) * 2.1
          : kind === 'crystal'
            ? 11 + (i % 5) * 2.2
            : 10 + (i % 6) * 1.9;
      const dur = isNear ? Math.max(7.2, baseDur * 0.72) : baseDur;
      const delay = -((i * 1.37) % dur);
      const drift = (i % 2 === 0 ? 1 : -1) * (12 + (i % 5) * 7);
      const rot = (i % 2 === 0 ? 1 : -1) * (120 + (i % 4) * 60);

      let size, alpha;
      if (kind === 'crystal') {
        size = (isNear ? 15 : 10) + (i % 4) * 2;
        alpha = isNear ? 0.42 : 0.58 + (i % 3) * 0.14;
        flake.innerHTML = FLAKE_SVGS.crystal;
      } else if (kind === 'star') {
        size = (isNear ? 11 : 7) + (i % 4) * 1.6;
        alpha = isGoldSpark ? 0.85 : 0.52 + (i % 3) * 0.15;
        flake.innerHTML = FLAKE_SVGS.star;
      } else if (kind === 'cross') {
        size = 6.5 + (i % 3) * 1.5;
        alpha = 0.45 + (i % 3) * 0.14;
        flake.innerHTML = FLAKE_SVGS.cross;
      } else {
        size = 2.2 + (i % 4) * 0.9;
        alpha = 0.34 + (i % 4) * 0.14;
      }

      flake.style.setProperty('--x', `${x.toFixed(2)}%`);
      flake.style.setProperty('--size', `${size.toFixed(1)}px`);
      flake.style.setProperty('--dur', `${dur.toFixed(1)}s`);
      flake.style.setProperty('--delay', `${delay.toFixed(2)}s`);
      flake.style.setProperty('--drift', `${drift}px`);
      flake.style.setProperty('--rot', `${rot}deg`);
      flake.style.setProperty('--alpha', `${alpha.toFixed(2)}`);
      frag.appendChild(flake);
    }
    snowLayer.appendChild(frag);
    document.body.appendChild(snowLayer);
  }
}

// Check restaurant open status based on Iran standard time (Asia/Tehran)
// Hours: 11:30 AM to 23:15 PM daily
function getRestaurantOpenStatus() {
  try {
    const now = new Date();
    const tehranTimeStr = now.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Tehran',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit'
    });
    const [h, m] = tehranTimeStr.split(':').map(Number);
    const currentMins = h * 60 + m;
    const openMins = 11 * 60 + 30; // 11:30 = 690 mins
    const closeMins = 23 * 60 + 15; // 23:15 = 1395 mins
    const isOpen = currentMins >= openMins && currentMins < closeMins;

    if (isOpen) {
      const minsLeft = closeMins - currentMins;
      if (minsLeft <= 60) {
        return {
          isOpen: true,
          text: minsLeft <= 1 ? 'در حال بسته شدن' : `بسته شدن تا ${toPersianDigits(minsLeft)} دقیقه دیگر`,
          badgeClass: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
          dotClass: 'bg-amber-400 animate-pulse',
          tooltip: 'آخرین فرصت ثبت سفارش امشب تا ساعت ۲۳:۱۵'
        };
      }
      return {
        isOpen: true,
        text: 'هم‌اکنون باز است',
        badgeClass: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
        dotClass: 'bg-emerald-400 animate-pulse',
        tooltip: 'پذیرش سفارشات تلفنی و آنلاین اسنپ‌فود (۱۱:۳۰ تا ۲۳:۱۵)'
      };
    } else {
      const minsToOpen = openMins - currentMins;
      if (minsToOpen > 0 && minsToOpen <= 60) {
        return {
          isOpen: false,
          text: `شروع سفارش تا ${toPersianDigits(minsToOpen)} دقیقه دیگر`,
          badgeClass: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
          dotClass: 'bg-amber-400',
          tooltip: 'ساعات کاری آتیش: همه روزه از ۱۱:۳۰ صبح تا ۲۳:۱۵ شب'
        };
      }
      return {
        isOpen: false,
        text: 'هم‌اکنون بسته است',
        badgeClass: 'bg-rose-500/15 border-rose-500/30 text-rose-400',
        dotClass: 'bg-rose-400',
        tooltip: 'ساعات کاری آتیش: همه روزه از ۱۱:۳۰ صبح تا ۲۳:۱۵ شب'
      };
    }
  } catch (e) {
    return {
      isOpen: true,
      text: 'هم‌اکنون باز است',
      badgeClass: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
      dotClass: 'bg-emerald-400 animate-pulse',
      tooltip: 'پذیرش سفارشات تلفنی و آنلاین اسنپ‌فود'
    };
  }
}

// Icons dictionary
const ICONS = {
  search: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>`,
  phone: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>`,
  scooter: `<svg class="w-5 h-5 -scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M5 18H3c-.6 0-1-.4-1-1V7c0-.6.4-1 1-1h10c.6 0 1 .4 1 1v11"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M14 9h4l4 4v5h-3"/><circle stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" cx="19" cy="18" r="2"/><circle stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" cx="7" cy="18" r="2"/></svg>`,
  instagram: `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>`,
  clock: `<svg class="w-4 h-4 text-amber-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
  location: `<svg class="w-4 h-4 text-amber-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`,
  close: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M6 18L18 6M6 6l12 12"/></svg>`,
  menuIcon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M4 6h16M4 12h16M4 18h16"/></svg>`,
  tray: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"/></svg>`,
  plus: `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"/></svg>`,
  minus: `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M20 12H4"/></svg>`,
  trash: `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>`,
  layers: `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>`,
  copy: `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"/></svg>`
};

// Anatomy Layers Definition (Lincoln oven, Sesame bread, No Bacon, Pure Gouda)
const BURGER_LAYERS = [
  {
    title: "نان کنجدی تازه",
    desc: "نان لطیف و معطر دست‌ساز با کنجد درجه یک.",
    icon: "🍞"
  },
  {
    title: "سس مخصوص آتیش",
    desc: "فرمول انحصاری و دست‌ساز فست‌فود آتیش با عطر ادویه‌جات ویژه و چاشنی دلپذیر.",
    icon: "🍯"
  },
  {
    title: "پنیر گودا",
    desc: "ورقه‌های پنیر گودا روی برگر گرم با طعم اصیل و لذیذ.",
    icon: "🧀"
  },
  {
    title: "گوشت خالص برگر دست‌ساز",
    desc: "۱۰۰٪ گوشت خالص و گرم گوساله با طبخ مخصوص و حفظ کامل آبدار بودن گوشت.",
    icon: "🥩"
  },
  {
    title: "قارچ و پیاز",
    desc: "ترکیب قارچ تفت‌داده و پیاز که طعم فوق‌العاده‌ای به آتیش برگر می‌بخشد.",
    icon: "🍄"
  },
  {
    title: "خیارشور و سبزیجات تازه",
    desc: "خیارشور تازه، کاهو پیچ ترد و گوجه فرنگی به همراه نان تازه کنجدی.",
    icon: "🥒"
  }
];

function selectDeliveryNeighborhood(placeId) {
  const restaurant = menuData?.restaurant || CONFIG;
  const { neighborhoods } = deliveryData;
  const place = neighborhoods.find(n => n.id === placeId);
  if (!place) return;
  selectedNeighborhoodId = placeId;
  const isDirect = place.zone === 'direct';

  // Update interactive chips
  document.querySelectorAll('.delivery-chip-btn').forEach(btn => {
    const isSel = btn.dataset.id === placeId;
    const thisPlace = neighborhoods.find(n => n.id === btn.dataset.id);
    const thisName = thisPlace ? thisPlace.name : '';
    btn.className = `delivery-chip-btn text-[11px] px-3 py-1.5 rounded-full font-semibold transition border whitespace-nowrap ${
      isSel 
        ? 'bg-white/[0.16] text-white border-white/[0.34] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]' 
        : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
    }`;
    btn.textContent = thisName;
  });

  // Update pure 1-line Info Table Strip (no duplicate call/snapp button)
  const statusCard = document.getElementById('delivery-status-card');
  if (statusCard) {
    statusCard.className = 'px-3 py-2.5 min-h-[58px] rounded-xl bg-white/[0.035] border border-white/[0.09] flex items-center justify-between gap-2 transition-all duration-200';
    
    const cardTitle = document.getElementById('delivery-card-title');
    if (cardTitle) cardTitle.textContent = `ارسال به ${place.name}`;

    const cardBadge = document.getElementById('delivery-card-badge');
    if (cardBadge) {
      cardBadge.textContent = place.badge.replace(/[⚡️🛵✨]/g, '').trim();
      cardBadge.className = `text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
        isDirect 
          ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25' 
          : 'bg-pink-500/12 text-pink-300 border-pink-500/25'
      }`;
    }

    const cardTime = document.getElementById('delivery-card-time');
    if (cardTime) cardTime.textContent = place.time;
  }

  // Update SVG active pulse position
  const pulse = document.getElementById('delivery-active-pulse');
  if (pulse) {
    pulse.setAttribute('transform', `translate(${place.x} ${place.y})`);
  }

  // Update Map text labels active state
  document.querySelectorAll('#delivery-map-text-labels text').forEach(t => {
    const isSel = t.dataset.id === placeId;
    t.classList.toggle('active-place', isSel);
  });

  // Update map pin markers
  document.querySelectorAll('.delivery-pin-group').forEach(group => {
    const isSel = group.dataset.id === placeId;
    const circle = group.querySelector('circle');
    if (circle) {
      const p = neighborhoods.find(n => n.id === group.dataset.id);
      circle.setAttribute('r', isSel ? '9' : '6');
      circle.setAttribute('stroke-width', isSel ? '2.5' : '1.5');
      circle.setAttribute('fill', isSel ? '#f59e0b' : (p?.zone === 'direct' ? '#ef4444' : '#ff00a6'));
      circle.setAttribute('fill-opacity', isSel ? '1' : '0.85');
    }
  });
}

function renderDeliveryArea(restaurant) {
  const { restaurantArea, snappfoodArea, neighborhoods, note } = deliveryData;
  const activePlace = neighborhoods.find(n => n.id === selectedNeighborhoodId) || neighborhoods[0];
  const isDirect = activePlace.zone === 'direct';

  return `
    <section id="delivery-area" class="w-full rounded-2xl bg-white/[0.025] overflow-hidden p-4 border border-white/[0.07] text-right" aria-labelledby="delivery-title">
      <!-- Clean Header + Inline Legend -->
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <h2 id="delivery-title" class="text-sm sm:text-base font-black text-white">محدوده ارسال پیک</h2>
        <div class="flex items-center gap-3 text-[10.5px] text-zinc-400">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-red-500/90"></span>
            <span>پیک اختصاصی</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full border border-dashed border-pink-400"></span>
            <span>اسنپ‌فود</span>
          </span>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-center">
        <!-- Radar Map (Second on mobile so chips + result are instant, Left on desktop) -->
        <div class="lg:col-span-5 order-2 lg:order-2 w-full flex justify-center">
          <div class="relative w-full max-w-[420px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#121417]">
            <svg id="delivery-radar-svg" viewBox="0 0 520 420" class="w-full h-auto block select-none" role="img" aria-labelledby="delivery-map-title delivery-map-desc">
              <title id="delivery-map-title">نمای هوشمند محدوده ارسال آتیش</title>
              <desc id="delivery-map-desc">دایره قرمز محدوده پیک مستقیم و خط‌چین صورتی محدوده اسنپ‌فود است.</desc>
              <defs>
                <pattern id="delivery-grid" width="42" height="42" patternUnits="userSpaceOnUse">
                  <path d="M42 0H0V42" fill="none" stroke="#ffffff" stroke-opacity=".03"/>
                </pattern>
              </defs>
              <rect width="520" height="420" fill="#14171a"/>
              <rect width="520" height="420" fill="url(#delivery-grid)"/>
              <g fill="#1a2822" opacity=".65">
                <path d="M0 0H177L160 35 100 54 59 102 0 83Z"/>
                <path d="M360 0H520V100L476 85 438 36Z"/>
                <path d="M16 330L81 317 114 377 83 420H0Z"/>
              </g>
              <g fill="none" stroke="#2b3135" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
                <!-- بزرگراه صدر (Sadr Expressway) -->
                <path d="M-20 115 L145 108 L260 116 L380 98 L545 115"/>
                <!-- خیابان شهید کلاهدوز / دولت (Dowlat Street) -->
                <path d="M-20 208 L140 206 L260 210 L370 212 L545 218"/>
                <!-- خیابان شریعتی (Shariati Street) -->
                <path d="M145 -10 L145 108 L140 206 L135 315 L130 430"/>
                <!-- خیابان دیباجی (Dibaji Street) -->
                <path d="M255 116 L255 210"/>
                <!-- خیابان پاسداران (Pasdaran Avenue) -->
                <path d="M375 -10 L375 100 L370 212 L365 315 L360 430"/>
                <!-- بزرگراه همت / میرداماد (Southern Corridor) -->
                <path d="M-20 345 L135 335 L260 348 L390 340 L545 352"/>
              </g>
              <!-- Snappfood Zone Radius -->
              <circle cx="${snappfoodArea.cx}" cy="${snappfoodArea.cy}" r="${snappfoodArea.radius}" fill="#ff00a6" fill-opacity=".04" stroke="#ff00a6" stroke-width="2" stroke-dasharray="8 8"/>
              <!-- Direct Atish Delivery Zone Radius -->
              <circle cx="${restaurantArea.cx}" cy="${restaurantArea.cy}" r="${restaurantArea.radius}" fill="#ef4444" fill-opacity=".12" stroke="#ef4444" stroke-width="2.5"/>
              
              <!-- Neighborhood Pin Markers -->
              <g id="delivery-map-pins">
                ${neighborhoods.map(place => {
                  const isSelected = place.id === selectedNeighborhoodId;
                  return `
                    <g class="delivery-pin-group cursor-pointer" data-id="${place.id}" transform="translate(${place.x} ${place.y})">
                      <circle r="${isSelected ? '9' : '6'}" fill="${isSelected ? '#f59e0b' : (place.zone === 'direct' ? '#ef4444' : '#ff00a6')}" stroke="#ffffff" stroke-width="${isSelected ? '2.5' : '1.5'}" fill-opacity="${isSelected ? '1' : '0.85'}"/>
                    </g>
                  `;
                }).join('')}
              </g>

              <!-- Active Highlight Pin Pulse -->
              <g id="delivery-active-pulse" transform="translate(${activePlace.x} ${activePlace.y})">
                <circle r="22" fill="#f59e0b" fill-opacity=".35" class="animate-ping"/>
              </g>

              <!-- Neighborhood Labels -->
              <g class="delivery-place-labels" id="delivery-map-text-labels">
                ${neighborhoods.map(place => {
                  const isSelected = place.id === selectedNeighborhoodId;
                  return `<text x="${place.x}" y="${place.y - 11}" text-anchor="middle" data-id="${place.id}" class="${isSelected ? 'active-place' : ''}">${place.name}</text>`;
                }).join('')}
              </g>

              <!-- Restaurant Center Marker -->
              <g transform="translate(260 210)">
                <circle r="32" fill="#f59e0b" fill-opacity=".15" class="animate-pulse"/>
                <circle r="16" fill="#f59e0b" stroke="#14171a" stroke-width="4"/>
                <circle r="5" fill="#14171a"/>
              </g>
              <text x="260" y="196" class="delivery-brand-label" text-anchor="middle">🔥 آتیش</text>
              <text x="28" y="394" class="delivery-map-caption">نقشه تعاملی دلیوری · کلیک روی محله</text>
            </svg>
          </div>
        </div>

        <!-- Clean Neighborhood Selector & Minimal Result (First on mobile, Right on desktop) -->
        <div class="lg:col-span-7 order-1 lg:order-1 flex flex-col gap-3">
          <!-- Sleek Pill Chips (Zero Emojis, Zero Nested Box) -->
          <div class="flex flex-wrap gap-1.5" id="delivery-chips-container">
            ${neighborhoods.map(place => {
              const isSelected = place.id === selectedNeighborhoodId;
              return `
                <button 
                  type="button" 
                  data-id="${place.id}" 
                  class="delivery-chip-btn text-[11px] px-3 py-1.5 rounded-full font-semibold transition border whitespace-nowrap ${
                    isSelected 
                      ? 'bg-white/[0.16] text-white border-white/[0.34] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]' 
                      : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
                  }"
                >
                  ${place.name}
                </button>
              `;
            }).join('')}
          </div>

          <!-- Fixed-Height Info Table Strip (Zero Height Jump Across All Neighborhoods) -->
          <div id="delivery-status-card" class="px-3 py-2.5 min-h-[58px] rounded-xl bg-white/[0.035] border border-white/[0.09] flex items-center justify-between gap-2 transition-all duration-200">
            <div class="flex flex-col items-start gap-1 min-w-0">
              <h3 class="text-xs sm:text-sm font-black text-white truncate max-w-full" id="delivery-card-title">ارسال به ${activePlace.name}</h3>
              <span id="delivery-card-badge" class="text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                isDirect 
                  ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25' 
                  : 'bg-pink-500/12 text-pink-300 border-pink-500/25'
              }">
                ${activePlace.badge.replace(/[⚡️🛵✨]/g, '').trim()}
              </span>
            </div>
            <span class="text-xs font-extrabold text-amber-300 whitespace-nowrap flex-shrink-0" id="delivery-card-time">${activePlace.time}</span>
          </div>

          <p class="text-[10.5px] text-zinc-500 leading-relaxed">
            ${note}
          </p>
        </div>

      </div>
    </section>
  `;
}

// Bespoke Gourmet Illustrated SVG Food Icons for Category Bar (Crisp Retina, 0 Extra Assets)
function getCategoryIllustrationSvg(catId) {
  const map = {
    // 1. American Pizza (Juicy Angled Square/Pan Corner Slice with Melted Cheese Drips)
    'american-pizzas': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="apCrust" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f7c873"/><stop offset="60%" stop-color="#d9822b"/><stop offset="100%" stop-color="#9a4b12"/>
          </linearGradient>
          <linearGradient id="apCheese" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/>
          </linearGradient>
        </defs>
        <g transform="rotate(-10 32 32)">
          <!-- Thick 3D Pan Crust Edge (Top & Left Corner) -->
          <rect x="11" y="13" width="42" height="39" rx="7" fill="#8c4212"/>
          <rect x="11" y="11" width="42" height="37" rx="7" fill="url(#apCrust)"/>
          <path d="M17 14.5 H45" stroke="#fde68a" stroke-width="2" stroke-linecap="round" opacity="0.55"/>
          <!-- Sauce Base -->
          <rect x="15" y="17" width="35" height="29" rx="4" fill="#b91c1c"/>
          <!-- Rich Melted Square Cheese Piece with Juicy Bottom Cheese Drips -->
          <path d="M16.5 18.5 H48.5 V43 C48.5 45 46.5 46 45 44.5 L43.5 48 C42.5 50.5 40 50.5 39.5 47.5 L38.5 44.5 H33.5 L31.5 52 C30.5 54.5 28 54.5 27.5 51.5 L26 45 H22 L20.5 48.5 C19.5 50.5 17 50 16.5 47 Z" fill="url(#apCheese)"/>
          <!-- Glossy Pepperoni Rounds -->
          <circle cx="25.5" cy="27" r="4.5" fill="#dc2626"/><circle cx="24.2" cy="25.8" r="1.3" fill="#fca5a5" opacity="0.5"/>
          <circle cx="40" cy="26.5" r="4.3" fill="#b91c1c"/><circle cx="38.8" cy="25.3" r="1.2" fill="#fca5a5" opacity="0.45"/>
          <circle cx="35" cy="37.5" r="4.3" fill="#dc2626"/><circle cx="33.8" cy="36.3" r="1.2" fill="#fca5a5" opacity="0.5"/>
          <!-- Olives & Green Bell Pepper -->
          <circle cx="23" cy="37" r="2.1" fill="#18181b" stroke="#fde68a" stroke-width="0.6"/>
          <circle cx="33" cy="22.5" r="1.9" fill="#18181b" stroke="#fde68a" stroke-width="0.6"/>
          <path d="M40.5 34.5 q3 -2 4.6 0.6" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round" fill="none"/>
          <path d="M27.5 33 q2.5 2.2 4.3 0" stroke="#22c55e" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        </g>
      </svg>`,

    // 2. Family Pizza (4-Flavor Party Box Grid)
    'family-pizzas': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="fpCrust" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f7c97e"/><stop offset="100%" stop-color="#b96d22"/>
          </linearGradient>
        </defs>
        <rect x="6" y="11" width="52" height="44" rx="7" fill="#713710"/>
        <rect x="6" y="9" width="52" height="42" rx="7" fill="url(#fpCrust)"/>
        <!-- 4 Distinct Flavor Quadrants -->
        <rect x="10" y="13" width="21" height="16" rx="2.5" fill="#fbbf24"/>
        <rect x="33" y="13" width="21" height="16" rx="2.5" fill="#f59e0b"/>
        <rect x="10" y="31" width="21" height="16" rx="2.5" fill="#fcd34d"/>
        <rect x="33" y="31" width="21" height="16" rx="2.5" fill="#f97316"/>
        <!-- Cross slice lines -->
        <line x1="32" y1="12" x2="32" y2="48" stroke="#92400e" stroke-width="1.6"/>
        <line x1="9" y1="30" x2="55" y2="30" stroke="#92400e" stroke-width="1.6"/>
        <!-- Q1 Pepperoni -->
        <circle cx="16.5" cy="19" r="3" fill="#b91c1c"/><circle cx="25" cy="23.5" r="3" fill="#b91c1c"/>
        <!-- Q2 Veggie & Olive -->
        <circle cx="39" cy="19" r="2.2" fill="#16a34a"/><circle cx="47.5" cy="23" r="2.2" fill="#16a34a"/><circle cx="45" cy="17.5" r="1.8" fill="#18181b"/>
        <!-- Q3 Chicken & Mushroom -->
        <rect x="14" y="35" width="5" height="4" rx="1.5" fill="#fff7ed"/><rect x="22" y="40" width="5.5" height="4" rx="1.5" fill="#fde68a"/><circle cx="17" cy="43" r="1.8" fill="#a8763e"/>
        <!-- Q4 Meat & Cheese -->
        <circle cx="39" cy="37" r="2.8" fill="#7f1d1d"/><circle cx="48" cy="41.5" r="2.8" fill="#7f1d1d"/><circle cx="43.5" cy="43" r="2" fill="#fef08a"/>
      </svg>`,

    // 3. Italian Pizza (Classic Round Thin-Crust Wood-Fired)
    'italian-pizzas': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <radialGradient id="ipCrust" cx="42%" cy="38%" r="60%">
            <stop offset="0%" stop-color="#f7c873"/><stop offset="78%" stop-color="#d9872b"/><stop offset="100%" stop-color="#9a4b12"/>
          </radialGradient>
          <radialGradient id="ipCheese" cx="45%" cy="40%" r="58%">
            <stop offset="0%" stop-color="#fef08a"/><stop offset="65%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#ea580c"/>
          </radialGradient>
        </defs>
        <circle cx="32" cy="33" r="25" fill="#6b3410"/>
        <circle cx="32" cy="31.5" r="25" fill="url(#ipCrust)"/>
        <circle cx="32" cy="31.5" r="20.5" fill="#c81e1e"/>
        <circle cx="32" cy="31.5" r="19" fill="url(#ipCheese)"/>
        <!-- Subtle slice lines -->
        <path d="M32 12.5 V50.5 M13 31.5 H51 M18.5 18 L45.5 45 M45.5 18 L18.5 45" stroke="#b45309" stroke-width="0.8" opacity="0.35"/>
        <!-- Pepperoni rounds -->
        <circle cx="24" cy="23" r="4" fill="#b91c1c"/><circle cx="40" cy="24" r="3.8" fill="#b91c1c"/>
        <circle cx="23" cy="39" r="3.8" fill="#b91c1c"/><circle cx="39" cy="40" r="4" fill="#b91c1c"/>
        <circle cx="32" cy="31.5" r="3.6" fill="#dc2626"/>
        <!-- Basil leaves & black olives -->
        <ellipse cx="32" cy="19" rx="3.4" ry="1.8" transform="rotate(-25 32 19)" fill="#16a34a"/>
        <ellipse cx="31" cy="43" rx="3.2" ry="1.7" transform="rotate(20 31 43)" fill="#16a34a"/>
        <circle cx="19.5" cy="31" r="2" fill="#18181b"/><circle cx="44.5" cy="32" r="2" fill="#18181b"/>
      </svg>`,

    // 4. Gourmet Burger (Brioche Bun, Melted Cheddar Drip, Patty, Lettuce, Tomato)
    'burgers': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="bgBun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f7b955"/><stop offset="65%" stop-color="#d97724"/><stop offset="100%" stop-color="#a85012"/>
          </linearGradient>
          <linearGradient id="bgPatty" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#6b2f1a"/><stop offset="100%" stop-color="#3b150a"/>
          </linearGradient>
        </defs>
        <!-- Bottom Bun -->
        <path d="M12 45 h40 c0 5-4 8-10 8 H22 c-6 0-10-3-10-8z" fill="#c97224"/>
        <!-- Lettuce wave -->
        <path d="M9 42 q5-4 10 0 t10 0 t10 0 t10 0 t6-1 v4 q-5 3-10 0 t-10 0 t-10 0 t-10 0 t-6-1z" fill="#22c55e"/>
        <!-- Tomato slice -->
        <rect x="11" y="38.5" width="42" height="4" rx="2" fill="#dc2626"/>
        <!-- Beef Patty -->
        <rect x="10" y="32" width="44" height="8" rx="4" fill="url(#bgPatty)"/>
        <!-- Melted Cheddar Drip -->
        <path d="M11 32 h42 l-2 4.5 c-3 1-5-1.5-8 1.5 c-3 3-5 4-7 0 c-2-3.5-5-1-8 1 c-3 2-5 0-8-2.5 c-2-1.5-5 1-9-1z" fill="#facc15"/>
        <!-- Top Brioche Dome -->
        <path d="M10 31 C10 16 19 10 32 10 C45 10 54 16 54 31 Z" fill="url(#bgBun)"/>
        <path d="M18 17 C22 13 30 12 36 13.5" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.55"/>
        <!-- Sesame seeds -->
        <ellipse cx="23" cy="18" rx="1.6" ry="0.9" transform="rotate(-18 23 18)" fill="#fef3c7"/>
        <ellipse cx="32" cy="15.5" rx="1.6" ry="0.9" fill="#fef3c7"/>
        <ellipse cx="41" cy="18.5" rx="1.6" ry="0.9" transform="rotate(18 41 18.5)" fill="#fef3c7"/>
        <ellipse cx="28" cy="22.5" rx="1.5" ry="0.85" transform="rotate(-10 28 22.5)" fill="#fef3c7"/>
        <ellipse cx="37" cy="23" rx="1.5" ry="0.85" transform="rotate(14 37 23)" fill="#fef3c7"/>
      </svg>`,

    // 5. Sandwiches (Toasted Baguette Sub with Layers)
    'sandwiches': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="swBread" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f7c873"/><stop offset="100%" stop-color="#b8661d"/>
          </linearGradient>
        </defs>
        <g transform="rotate(-24 32 32)">
          <!-- Bottom Baguette -->
          <rect x="6" y="33" width="52" height="10" rx="5" fill="#b4601b"/>
          <!-- Lettuce & Tomato -->
          <path d="M9 32 q5-4 10 0 t10 0 t10 0 t10 0 t6-1 v4 H9z" fill="#22c55e"/>
          <circle cx="18" cy="31" r="3.2" fill="#ef4444"/><circle cx="32" cy="31" r="3.2" fill="#ef4444"/><circle cx="46" cy="31" r="3.2" fill="#ef4444"/>
          <!-- Roast Meat & Melted Cheese -->
          <rect x="9" y="26" width="46" height="6" rx="3" fill="#7c2d12"/>
          <path d="M12 26 h40 l-3 4 -6-2 -7 3 -8-3 -7 2 -6-2z" fill="#facc15"/>
          <!-- Top Baguette Crust -->
          <path d="M6 27 C6 19 13 17 32 17 C51 17 58 19 58 27 Z" fill="url(#swBread)"/>
          <!-- Baguette Score Cuts -->
          <path d="M18 19 l-3 5 M30 18.5 l-3 5 M42 19 l-3 5" stroke="#fef3c7" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
        </g>
      </svg>`,

    // 6. Fried Chicken (Crispy Golden Drumstick & Tender)
    'fried': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <radialGradient id="frGold" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#fbbf24"/><stop offset="55%" stop-color="#d97706"/><stop offset="100%" stop-color="#92400e"/>
          </radialGradient>
        </defs>
        <!-- Back crispy strip -->
        <g transform="rotate(22 36 34)">
          <rect x="26" y="18" width="16" height="32" rx="8" fill="#b45309"/>
          <rect x="27.5" y="19.5" width="13" height="29" rx="6.5" fill="url(#frGold)"/>
        </g>
        <!-- Hero Drumstick -->
        <g transform="rotate(-32 30 34)">
          <!-- Bone -->
          <rect x="26" y="42" width="7" height="13" rx="2.5" fill="#fef3c7"/>
          <circle cx="26.5" cy="55" r="3.4" fill="#fde68a"/>
          <circle cx="32.5" cy="55" r="3.4" fill="#fde68a"/>
          <!-- Crispy Drumstick Meat -->
          <path d="M17 24 C17 13 24 9 30 9 C38 9 43 15 43 25 C43 34 38 43 30 44 C22 43 17 34 17 24 Z" fill="url(#frGold)"/>
          <!-- Crunchy texture flecks -->
          <circle cx="24" cy="19" r="2.2" fill="#fde68a" opacity="0.55"/>
          <circle cx="35" cy="23" r="1.8" fill="#78350f" opacity="0.45"/>
          <circle cx="27" cy="31" r="2" fill="#78350f" opacity="0.4"/>
          <circle cx="33" cy="16" r="1.6" fill="#fef3c7" opacity="0.55"/>
        </g>
      </svg>`,

    // 7. Sides & Fries (Golden Fries in Sleek Charcoal-Gold Box)
    'sides': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="fryStick" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#eab308"/>
          </linearGradient>
          <linearGradient id="fryBox" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#dc2626"/><stop offset="100%" stop-color="#991b1b"/>
          </linearGradient>
        </defs>
        <!-- Crisp Golden Fries -->
        <rect x="16" y="13" width="5.5" height="24" rx="2" transform="rotate(-12 18 25)" fill="#f59e0b"/>
        <rect x="22" y="9" width="5.5" height="27" rx="2" transform="rotate(-5 24 22)" fill="url(#fryStick)"/>
        <rect x="29" y="7" width="6" height="29" rx="2" fill="#fde047"/>
        <rect x="36" y="10" width="5.5" height="26" rx="2" transform="rotate(6 38 22)" fill="url(#fryStick)"/>
        <rect x="42" y="14" width="5.5" height="23" rx="2" transform="rotate(13 44 25)" fill="#f59e0b"/>
        <!-- Carton -->
        <path d="M13 28 L18 55 C18.5 57 20 58 22 58 H42 C44 58 45.5 57 46 55 L51 28 Q32 36 13 28 Z" fill="url(#fryBox)"/>
        <!-- Golden Flame Accent on Carton -->
        <path d="M32 39 C35 43 36.5 46 34.5 49 C33.5 50.5 30.5 50.5 29.5 49 C27.5 46 29 43 32 39 Z" fill="#fbbf24"/>
      </svg>`,

    // 8. Cold Drinks (Chilled Sparkling Cola Cup with Ice & Straw)
    'drinks': `
      <svg viewBox="0 0 64 64" class="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="drCola" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#7c2d12"/><stop offset="55%" stop-color="#3b1106"/><stop offset="100%" stop-color="#1c0703"/>
          </linearGradient>
        </defs>
        <!-- Straw -->
        <path d="M36 22 L40 8 L48 6" stroke="#ef4444" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <!-- Glass Cup -->
        <path d="M18 20 H46 L42 55 C41.6 57 40 58 38 58 H26 C24 58 22.4 57 22 55 Z" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>
        <!-- Cola Liquid -->
        <path d="M20.5 25 H43.5 L40.2 54.5 C40 55.6 39 56.2 37.8 56.2 H26.2 C25 56.2 24 55.6 23.8 54.5 Z" fill="url(#drCola)"/>
        <!-- Ice Cubes & Fizz -->
        <rect x="24" y="27" width="8" height="7" rx="1.8" transform="rotate(-12 28 30)" fill="rgba(255,255,255,0.55)"/>
        <rect x="33" y="29" width="7.5" height="6.5" rx="1.8" transform="rotate(14 36 32)" fill="rgba(255,255,255,0.42)"/>
        <circle cx="28" cy="43" r="1.4" fill="#fde68a" opacity="0.65"/>
        <circle cx="35" cy="48" r="1.2" fill="#fde68a" opacity="0.55"/>
        <circle cx="31" cy="51" r="1" fill="#ffffff" opacity="0.55"/>
        <!-- Glass highlight -->
        <path d="M22.5 24 L25 52" stroke="rgba(255,255,255,0.35)" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`
  };
  return map[catId] || map['american-pizzas'];
}

function renderApp() {
  const app = document.getElementById('app');
  if (!app) return;

  christmasState = getChristmasSeasonState();
  initChristmasEffects();

  const restaurant = menuData?.restaurant || CONFIG;
  const categories = menuData?.categories || [];
  const trayCount = getTrayTotalCount();
  const openStatus = getRestaurantOpenStatus();
  const isXmas = christmasState.isActive;
  const isNyeGala = christmasState.isActive && christmasState.isNewYearEve;
  const isYalda = christmasState.isYalda;
  const isNowruz = christmasState.isNowruz;
  const isValentine = christmasState.isValentine;

  app.innerHTML = `
    <!-- Responsive Header (Mobile + Desktop) -->
    <header class="sticky top-0 z-40 glass-header border-b border-white/[0.08] px-4 sm:px-6 lg:px-8 py-3">
      ${isNyeGala ? `
        <!-- Twinkling Warm Fairy-Light Garland Draped Under Header (Dec 31 – Jan 2 NYE Gala Only) -->
        <div class="xmas-gala-garland" aria-hidden="true">
          <svg viewBox="0 0 1200 18" preserveAspectRatio="none">
            <path d="M0,1 Q75,11 150,2 T300,2 T450,2 T600,2 T750,2 T900,2 T1050,2 T1200,1" fill="none" stroke="rgba(251,191,36,0.28)" stroke-width="1.2"/>
            ${[42, 112, 188, 264, 340, 416, 492, 568, 644, 720, 796, 872, 948, 1024, 1100, 1162].map((cx, idx) => {
              const cy = idx % 2 === 0 ? 9.5 : 6.5;
              const col = idx % 3 === 0 ? '#fbbf24' : idx % 3 === 1 ? '#ef4444' : '#fef3c7';
              const cls = `xmas-gala-bulb xmas-gala-bulb-${(idx % 3) + 1}`;
              return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="4.6" fill="${col}" opacity="0.22"/><circle class="${cls}" cx="${cx}" cy="${cy}" r="2.2" fill="${col}"/>`;
            }).join('')}
          </svg>
        </div>
      ` : ''}
      <div class="w-full max-w-7xl mx-auto flex items-center justify-between gap-3 md:grid md:grid-cols-[1fr_minmax(280px,460px)_1fr] md:items-center md:gap-6">
        
        <!-- Logo & Title -->
        <a href="#" id="header-logo-link" class="flex items-center gap-2.5 min-w-0 md:justify-self-start" title="آتیش">
          <div class="xmas-logo-wrap w-9 h-9 sm:w-10 sm:h-10 flex-shrink-0">
            <img 
              src="${logoImg}" 
              alt="${restaurant.name}" 
              class="relative z-[1] w-full h-full object-contain cursor-pointer select-none"
            />
          </div>
          <div class="flex flex-col text-right min-w-0">
            <div class="text-xs sm:text-sm md:text-[15px] font-black text-white tracking-tight flex items-center gap-1.5 truncate leading-snug">
              <span>${restaurant.brandTitle}</span>
              <span id="header-status-dot" class="w-2 h-2 rounded-full ${openStatus.dotClass} flex-shrink-0" title="${openStatus.text}"></span>
            </div>
            <div class="text-[10px] sm:text-[11px] ${isValentine ? 'text-pink-200/90' : isNowruz ? 'text-teal-200/90' : isYalda ? 'text-rose-200/90' : 'text-amber-400/90'} font-medium truncate hidden sm:block leading-tight mt-0.5">
              ${isValentine ? christmasState.valentineGreeting : isNowruz ? christmasState.nowruzGreeting : isYalda ? christmasState.yaldaGreeting : isNyeGala ? '✨ جشن شب سال نو میلادی آتیش' : isXmas ? '🎄 کریسمس مبارک · فصل زمستانی آتیش' : restaurant.brandSubtitle}
            </div>
          </div>
        </a>

        <!-- Desktop Persistent Search Bar (Centered on md and up) -->
        <div class="hidden md:flex w-full">
          <div class="relative w-full rounded-full overflow-hidden">
            <span class="z-[2] absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-zinc-400">
              ${ICONS.search}
            </span>
            <input 
              type="text" 
              id="desktop-search-input" 
              value="${escapeHtml(searchQuery)}"
              placeholder="جستجوی سریع (پیتزا، برگر، پپرونی، استیک...)" 
              class="relative z-[1] w-full bg-[#16161a]/95 border border-white/[0.11] hover:border-white/[0.2] focus:border-amber-400/40 text-white text-xs rounded-full pr-10 pl-9 h-10 focus:outline-none placeholder-zinc-500 transition shadow-inner"
            />
            <button 
              id="clear-desktop-search-btn" 
              class="${searchQuery ? '' : 'hidden'} z-[2] absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-400 hover:text-white"
              aria-label="پاک کردن جستجو"
            >
              ${ICONS.close}
            </button>
          </div>
        </div>

        <!-- Header Actions -->
        <div class="flex items-center gap-1.5 sm:gap-2 flex-shrink-0 md:justify-self-end">
          
          <!-- Desktop Call Button (Borderless Matte Capsule) -->
          <a 
            href="tel:${restaurant.phone}"
            class="hidden lg:flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#222228] hover:bg-[#2d2d35] text-zinc-200 hover:text-white text-xs font-medium transition flex-shrink-0 [&_svg]:w-4 [&_svg]:h-4"
            title="تماس برای سفارش تلفنی"
            aria-label="تماس تلفنی ۰۲۱-۲۲۵۶۱۹۴۹"
          >
            ${ICONS.phone}
            <span dir="ltr" class="inline-flex items-center tracking-wider font-semibold text-[11.5px]">
              <span>۰۲۱</span><span>-</span><span>۲۲۵۶۱۹۴۹</span>
            </span>
          </a>

          <!-- Desktop SnappFood Icon Disc -->
          <a 
            href="${restaurant.snappfoodUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-[#222228] hover:bg-[#2d2d35] text-zinc-200 hover:text-white transition flex-shrink-0 [&_svg]:w-[17px] [&_svg]:h-[17px]"
            title="سفارش در اسنپ‌فود"
            aria-label="سفارش در اسنپ‌فود"
          >
            ${ICONS.scooter}
          </a>

          <!-- Desktop Instagram Icon Disc -->
          <a 
            href="${restaurant.instagramUrl || CONFIG.instagramUrl || 'https://instagram.com/atishfood'}"
            target="_blank"
            rel="noopener noreferrer"
            class="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-[#222228] hover:bg-[#2d2d35] text-zinc-200 hover:text-white transition flex-shrink-0 [&_svg]:w-[16px] [&_svg]:h-[16px]"
            title="اینستاگرام رسمی آتیش"
            aria-label="اینستاگرام رسمی آتیش"
          >
            ${ICONS.instagram}
          </a>

          <!-- Mobile Search Toggle Disc -->
          <button 
            id="toggle-search-btn" 
            aria-label="جستجوی غذا"
            class="md:hidden w-9 h-9 rounded-full bg-[#24242a] hover:bg-[#303038] active:scale-95 flex items-center justify-center text-zinc-200 hover:text-white transition flex-shrink-0"
          >
            ${ICONS.search}
          </button>

          <!-- Order Tray (List) Borderless Matte Capsule -->
          <button 
            id="open-tray-btn" 
            aria-label="سبد سفارش"
            class="header-tray-cta relative px-3.5 md:px-4 h-9 rounded-full bg-[#24242a] hover:bg-[#303038] active:scale-95 text-white flex items-center gap-1.5 text-xs font-bold transition flex-shrink-0 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-amber-400"
          >
            ${ICONS.tray}
            <span class="text-[11px] sm:text-xs">پیش‌فاکتور</span>
            <span id="header-tray-badge" class="${trayCount > 0 ? '' : 'hidden'} bg-amber-400 text-zinc-950 font-black text-[10px] px-1.5 py-0.2 rounded-full min-w-[18px] text-center">
              ${toPersianDigits(trayCount)}
            </span>
          </button>
        </div>
      </div>

      <!-- Mobile Expandable Search Input -->
      <div id="search-container" class="${searchActive ? '' : 'hidden'} md:hidden w-full max-w-md mx-auto pt-3">
        <div class="relative rounded-full overflow-hidden">
          <span class="z-[2] absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-zinc-400">
            ${ICONS.search}
          </span>
          <input 
            type="text" 
            id="menu-search-input" 
            value="${escapeHtml(searchQuery)}"
            placeholder="جستجوی پیتزا، برگر، ساندویچ، سوخاری..." 
            class="relative z-[1] w-full bg-[#16161a]/95 border border-white/[0.12] text-white text-xs rounded-full pr-10 pl-9 py-2.5 focus:outline-none placeholder-zinc-500 shadow-inner"
          />
          <button 
            id="clear-search-btn" 
            class="${searchQuery ? '' : 'hidden'} z-[2] absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-400 hover:text-white"
          >
            ${ICONS.close}
          </button>
        </div>
      </div>
    </header>

    <!-- Main Responsive Container (Mobile Phone + Desktop) -->
    <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 md:pb-16">

      <!-- High-Impact Seamless Hero (Default, Christmas, Valentine & Nowruz = Floating Beast Hero; Yalda = Dedicated Seasonal Hero) -->
      <section class="atish-seamless-hero relative overflow-hidden mb-0 text-right ${isYalda ? 'min-h-[205px] sm:min-h-[275px] lg:min-h-[325px]' : 'min-h-[245px] sm:min-h-[325px] lg:min-h-[385px]'} flex items-center group">
        <div class="atish-hero-media-wrap absolute inset-0 pointer-events-none overflow-hidden">
          ${isYalda ? `
          <img
            src="/images/atish-hero-yalda.webp"
            alt="پیتزاهای آتیش ویژه شب یلدا"
            fetchpriority="high"
            class="atish-hero-feathered-img w-full h-full object-cover object-[14%_54%] sm:object-[18%_52%] group-hover:scale-[1.025] transition-transform duration-1000"
          />
          ` : `
          <img
            src="${
              isValentine ? '/images/atish-hero-valentine.webp?v=4' :
              isNowruz ? '/images/atish-hero-nowruz.webp?v=2' :
              isNyeGala ? '/images/atish-hero-christmas.webp?v=3' :
              '/images/atish-hero-american-beast.webp'
            }"
            alt="${
              isValentine ? 'پیتزا پپرونی با خمیر قلبی ویژه ولنتاین و سپندارمذگان' :
              isNowruz ? 'آتیش برگر ویژه نوروز با شکوفه‌های بهاری' :
              isNyeGala ? 'پیتزا پنجره‌ای آمریکایی آتیش ویژه جشن شب سال نو میلادی' :
              'اسلایس پیتزا پنجره‌ای آمریکایی آتیش با پنیر کش‌دار داغ و پپرونی'
            }"
            fetchpriority="high"
            decoding="async"
            class="atish-hero-feathered-img atish-beast-hero-img w-full h-full object-cover object-[24%_50%] sm:object-contain sm:object-left"
          />
          `}
          <!-- Light Focused Right-Side Scrim ONLY Behind Text (Zero Shadow Over the Pizza!) -->
          <div class="absolute inset-0 bg-gradient-to-l from-[#0e0e10]/90 via-[#0e0e10]/32 via-[38%] to-transparent"></div>
          <!-- Soft Left-Edge Dissolve Into #0e0e10 -->
          <div class="absolute inset-y-0 left-0 w-8 sm:w-16 lg:w-24 bg-gradient-to-r from-[#0e0e10] via-[#0e0e10]/45 to-transparent"></div>
          <!-- Ultra-Subtle Top & Bottom Melt Into #0e0e10 -->
          <div class="absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-[#0e0e10] to-transparent"></div>
          <div class="absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-[#0e0e10] to-transparent"></div>
        </div>

        <!-- Compact Hero Content (No Bio Paragraph Over Food; Tight Buttons; Cards Stay Visible Below) -->
        <div class="relative z-[2] w-full py-5 sm:py-7 lg:py-8 max-w-[66%] sm:max-w-md lg:max-w-lg">
          <!-- Single Minimal Status Line -->
          <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] sm:text-xs text-zinc-200 font-medium mb-2 sm:mb-2.5 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
            <span id="restaurant-status-badge" class="inline-flex items-center gap-1.5 text-white font-semibold" title="${openStatus.tooltip}">
              <span id="restaurant-status-dot" class="w-1.5 h-1.5 rounded-full ${openStatus.dotClass}"></span>
              <span id="restaurant-status-text">${openStatus.text}</span>
            </span>
            <span class="text-zinc-500" aria-hidden="true">•</span>
            <span>★ ${restaurant.rating || '۴.۵'} اسنپ‌فود</span>
          </div>

          <!-- Bold Editorial Headline -->
          <h1 class="text-2xl sm:text-3xl lg:text-[42px] font-black text-white tracking-tight leading-[1.2] mb-1 drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)]">
            پیتزا <span class="text-gradient-fire">آتیش</span>
          </h1>
          <p class="text-[11.5px] sm:text-sm text-zinc-200 font-semibold tracking-tight mb-1 drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)]">
            ${restaurant.brandSubtitle || 'داغ، تازه، دست‌ساز'}
          </p>
          <div class="${isNyeGala ? 'mb-2.5 sm:mb-3' : 'mb-3.5 sm:mb-4'}">
            <button
              type="button"
              id="hero-catering-link"
              class="inline-flex items-center gap-1.5 text-[10.5px] sm:text-xs text-amber-300/90 hover:text-amber-200 font-semibold tracking-tight drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)] transition-colors cursor-pointer"
            >
              <svg class="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.3 6.7L21 11l-6.7 2.3L12 20l-2.3-6.7L3 11l6.7-2.3L12 2z"/></svg>
              <span>پذیرای سفارشات تولد، دورهمی و مهمانی‌ها</span>
            </button>
          </div>

          ${isNyeGala ? `
            <!-- Live New Year's Midnight Countdown & Fireworks Celebration Pill (Dec 31 – Jan 2 Only) -->
            <button
              type="button"
              id="xmas-nye-countdown-btn"
              class="xmas-nye-countdown-pill inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-amber-100 text-[10.5px] sm:text-xs font-bold mb-3 cursor-pointer active:scale-[0.97] transition-transform"
              title="کلیک برای آتش‌بازی جشن سال نو"
            >
              <svg class="w-3.5 h-3.5 text-amber-300 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1l2.6 7.4L22 11l-7.4 2.6L12 21l-2.6-7.4L2 11l7.4-2.6L12 1z"/></svg>
              <span id="xmas-nye-countdown-text" class="tabular-nums whitespace-nowrap">
                ${christmasState.isNewYearStarted
                  ? `سال نو ${toPersianDigits(christmasState.targetNewYear)} مبارک · آتش‌بازی`
                  : `شمارش معکوس سال ${toPersianDigits(christmasState.targetNewYear)} ...`}
              </span>
            </button>
          ` : ''}

          <!-- Hero Actions Stack: 2 Quiet Matte Utility Pills on Top + Aligned Primary Atish-Ember Spin Pill Underneath -->
          <div class="inline-flex flex-col items-stretch gap-2">
            <div class="inline-flex items-center gap-2">
              <button
                type="button"
                id="hero-info-btn"
                class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 h-8 sm:h-9 rounded-full bg-[#24242a]/95 hover:bg-[#303038] active:scale-[0.97] text-zinc-100 text-[10.5px] sm:text-xs font-semibold sm:backdrop-blur-md whitespace-nowrap transition-transform duration-75 cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5"
              >
                ${ICONS.location}
                <span>آدرس و پیک</span>
              </button>

              <button
                type="button"
                id="pwa-banner-install-btn"
                class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 h-8 sm:h-9 rounded-full bg-[#24242a]/95 hover:bg-[#303038] active:scale-[0.97] text-zinc-100 text-[10.5px] sm:text-xs font-semibold sm:backdrop-blur-md whitespace-nowrap transition-transform duration-75 cursor-pointer"
                title="نصب اپلیکیشن منوی آتیش روی صفحه اصلی"
              >
                <svg class="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
                <span>نصب اپ</span>
              </button>
            </div>

            <!-- Aligned Primary Atish-Ember Mystery Card CTA (Gift Box Icon + Exact Width Match) -->
            <button
              type="button"
              id="btn-open-spin-wheel"
              class="hidden spin-hero-pill w-full inline-flex items-center justify-between gap-2 px-3.5 sm:px-4 h-9 sm:h-10 rounded-full text-white cursor-pointer group transition-transform duration-100 active:scale-[0.97]"
            >
              <span class="spin-hero-sheen" aria-hidden="true"></span>
              <span class="relative z-[1] inline-flex items-center gap-1.5 min-w-0">
                <svg class="w-4 h-4 text-amber-100 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>
                <span class="text-[11px] sm:text-xs font-black tracking-tight whitespace-nowrap">کارت شانس · تا ۱۰٪</span>
              </span>
              <svg class="relative z-[1] w-3.5 h-3.5 text-white/85 flex-shrink-0 group-hover:-translate-x-0.5 transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            </button>
          </div>
        </div>
      </section>

      <!-- Sticky Category Bar (100% GPU-Composited Zero-Reflow Shrink on Scroll) -->
      <nav class="sticky sticky-category-nav z-30 -mx-4 sm:-mx-6 lg:-mx-8 mb-5">
        <div class="sticky-cat-bg" aria-hidden="true"></div>
        <div class="sticky-cat-border" aria-hidden="true"></div>
        <div class="sticky-cat-mover">
          <div id="category-bar" class="sticky-cat-track w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center overflow-x-auto no-scrollbar">
            <div class="cat-bar-inner flex items-center justify-center gap-3.5 sm:gap-5 lg:gap-6 mx-auto min-w-max px-1">
          ${categories.map(cat => {
            const isActive = currentCategory === cat.id;
            const iconSvg = getCategoryIllustrationSvg(cat.id);
            return `
              <button 
                type="button"
                data-category="${cat.id}" 
                class="cat-btn flex-shrink-0 flex flex-col items-center justify-center gap-1.5 group cursor-pointer ${isActive ? 'cat-btn-active' : ''}"
              >
                <span class="cat-icon-circle relative w-[52px] h-[52px] sm:w-[58px] sm:h-[58px] rounded-full flex items-center justify-center">
                  <span class="cat-svg-wrap w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] flex items-center justify-center">
                    ${iconSvg}
                  </span>
                </span>
                <span class="cat-label text-[10.5px] sm:text-xs font-bold whitespace-nowrap leading-tight">${cat.name}</span>
              </button>
            `;
          }).join('')}
            </div>
          </div>
        </div>
      </nav>

      <!-- Main Food Menu Container (Responsive Grid: 2 cols mobile, 3 tablet, 4 desktop) -->
      <main id="menu-container"></main>

      <!-- Minimal Hairline Footer (Address, Map & Hours live in dedicated #info sheet) -->
      <footer id="about-section" class="w-full max-w-7xl mx-auto border-t border-white/[0.08] mt-12 pt-5 pb-2 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-400">
        <div class="flex items-center gap-2">
          <img src="${logoImg}" alt="آتیش" class="w-5 h-5 object-contain opacity-90" />
          <span class="text-zinc-300 font-bold">${restaurant.brandTitle}</span>
          <span class="text-zinc-600">·</span>
          <span>${toPersianDigits(restaurant.workingHours)}</span>
        </div>
        <button
          type="button"
          id="footer-info-btn"
          class="inline-flex items-center gap-1.5 text-zinc-300 hover:text-amber-300 font-semibold transition cursor-pointer [&_svg]:w-4 [&_svg]:h-4"
        >
          ${ICONS.location}
          <span>آدرس، نقشه و اطلاعات تماس</span>
          <span aria-hidden="true">←</span>
        </button>
      </footer>
    </div>

    <!-- Dedicated Location, Map, Delivery Radar & Contact Endpoint Modal (#info) -->
    <div id="info-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div class="w-full max-w-4xl bg-[#131317] border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl text-right shadow-2xl max-h-[86dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden">
        <!-- Pinned Header (Always Visible & Reachable on Any Phone Screen) -->
        <div class="flex-shrink-0 px-4 sm:px-6 pt-3 sm:pt-4 pb-3.5 border-b border-white/[0.08] bg-[#131317]/95">
          <div class="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3 sm:hidden" aria-hidden="true"></div>
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <img src="${logoImg}" alt="آتیش" class="w-8 h-8 object-contain flex-shrink-0" />
              <div class="min-w-0">
                <h2 class="text-sm sm:text-base font-black text-white truncate">آدرس، محدوده پیک و تماس با آتیش</h2>
                <p class="text-[11px] text-zinc-400 truncate">ارسال سریع دروس و دولت · سفارش تلفنی و تحویل حضوری</p>
              </div>
            </div>
            <button type="button" id="close-info-modal-btn" class="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.1] flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer flex-shrink-0" aria-label="بستن">
              ${ICONS.close}
            </button>
          </div>
        </div>

        <!-- Scrollable Sheet Body -->
        <div class="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-3.5 text-xs sm:text-sm">
          <!-- Unified Hours, Address & Navigation Box -->
          <div class="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-3.5">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
              <!-- Hours -->
              <div class="md:col-span-5 flex items-start gap-2.5">
                <span class="text-amber-400 mt-0.5 flex-shrink-0">${ICONS.clock}</span>
                <div>
                  <div class="text-[11px] text-zinc-400 mb-0.5">ساعات کاری</div>
                  <div class="text-zinc-100 font-bold">${toPersianDigits(restaurant.workingHours)}</div>
                </div>
              </div>

              <!-- Address -->
              <div class="md:col-span-7 flex items-start gap-2.5 md:border-r md:border-white/[0.07] md:pr-4">
                <span class="text-amber-400 mt-0.5 flex-shrink-0">${ICONS.location}</span>
                <div class="flex-1">
                  <div class="text-[11px] text-zinc-400 mb-0.5">نشانی فست‌فود آتیش</div>
                  <div class="text-zinc-100 font-bold leading-relaxed">${toPersianDigits(restaurant.address)}</div>
                </div>
              </div>
            </div>

            <!-- Action Row: Google Maps & Neshan (Direct Exact Pins) -->
            <div class="grid grid-cols-2 gap-2 pt-3 border-t border-white/[0.06]">
              <a
                href="https://www.google.com/maps/search/?api=1&query=35.781,51.464"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center justify-center gap-1.5 h-10 px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-100 text-xs font-bold whitespace-nowrap transition"
              >
                <span>گوگل مپ</span>
              </a>
              <a
                href="https://neshan.org/maps/places/41d7cfbf46050dd4a21b1ff7696970a3#c35.781-51.464-18z-0p"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center justify-center gap-1.5 h-10 px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-100 text-xs font-bold whitespace-nowrap transition"
              >
                <span>مسیریاب نشان</span>
              </a>
            </div>
          </div>

          <!-- Parties, Birthdays & Large Orders Note -->
          <div class="p-3.5 rounded-2xl bg-amber-500/[0.06] border border-amber-500/[0.18] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-0.5">
              <div class="text-xs font-black text-amber-300">پذیرای سفارشات تولد، مهمانی و مجالس</div>
              <p class="text-[11.5px] text-zinc-300 leading-relaxed">
                سفارشات تعداد بالا با پخت هماهنگ و ارسال هم‌زمانِ داغ — با هماهنگی قبلی، حتی برای مناطق خارج از محدوده پیک عادی هم قابل ارسال است.
              </p>
            </div>
            <a
              href="tel:${restaurant.phone}"
              class="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-bold whitespace-nowrap transition flex-shrink-0 [&_svg]:w-3.5 [&_svg]:h-3.5"
            >
              ${ICONS.phone}
              <span>تماس جهت هماهنگی</span>
            </a>
          </div>

          <!-- Interactive Delivery Coverage Radar Map -->
          ${renderDeliveryArea(restaurant)}
        </div>
      </div>
    </div>

    <!-- Floating Sticky Order Tray Bar (Matte Velvet Capsule — Matches New Dock) -->
    <div 
      id="floating-tray-bar" 
      class="${trayCount > 0 ? '' : 'hidden'} fixed bottom-[86px] md:bottom-6 inset-x-4 md:inset-x-auto md:left-6 max-w-sm md:w-80 mx-auto z-40 bg-[#1e1e24]/95 md:backdrop-blur-xl border border-white/[0.07] text-white px-4 py-2.5 rounded-full shadow-[0_16px_36px_-8px_rgba(0,0,0,0.82)] flex items-center justify-between cursor-pointer hover:bg-[#25252d] transition"
    >
      <div class="flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-full bg-white/[0.09] flex items-center justify-center text-amber-400 [&_svg]:w-4 [&_svg]:h-4">
          ${ICONS.tray}
        </span>
        <div class="flex flex-col text-right leading-tight">
          <span class="text-xs font-black text-white">سفارش شما: <span id="floating-tray-count">${toPersianDigits(trayCount)}</span> قلم</span>
          <span id="floating-tray-total" class="text-[11px] font-bold text-amber-300 mt-0.5">${getTrayTotalPrice() > 0 ? formatPrice(getTrayTotalPrice()) : ''}</span>
        </div>
      </div>
      <div class="flex items-center gap-1 text-[11px] font-bold bg-white/[0.10] text-zinc-100 px-3 py-1.5 rounded-full">
        <span>مشاهده لیست</span>
        <span>←</span>
      </div>
    </div>

    <!-- Floating Unified Matte 4-Disc Bottom Dock (MOBILE ONLY: md:hidden) -->
    <nav class="contact-nav md:hidden" aria-label="دسترسی سریع">
      <!-- Single Unified Matte Dark Capsule with Menu (Orange-Red) + 3 Action Discs -->
      <div class="contact-nav-pill">
        <button id="nav-menu-btn" class="contact-nav-fab" aria-label="منوی غذاها" title="منو">
          ${ICONS.menuIcon}
        </button>
        <a href="${restaurant.instagramUrl || CONFIG.instagramUrl || 'https://instagram.com/atishfood'}" target="_blank" rel="noopener noreferrer" class="contact-nav-item contact-nav-instagram" aria-label="اینستاگرام آتیش" title="اینستاگرام">
          ${ICONS.instagram}
        </a>
        <a href="tel:${restaurant.phone}" class="contact-nav-item contact-nav-call" aria-label="تماس با آتیش" title="تماس">
          ${ICONS.phone}
        </a>
        <a href="${restaurant.snappfoodUrl}" target="_blank" rel="noopener noreferrer" class="contact-nav-item contact-nav-snapp" aria-label="اسنپ‌فود" title="اسنپ‌فود">
          ${ICONS.scooter}
        </a>
      </div>
    </nav>

    <!-- Item Detail Sheet Modal -->
    <div id="item-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div id="item-modal-box" class="w-full max-w-md bg-[#18181c] border-t sm:border border-white/[0.1] rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
      </div>
    </div>

    <!-- Order Tray Ticket Receipt Modal -->
    <div id="tray-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-center justify-center p-3 sm:p-4">
      <div id="tray-modal-box" class="w-full max-w-[400px] max-h-[92vh] overflow-y-auto no-scrollbar bg-transparent flex flex-col text-right select-none" style="-webkit-tap-highlight-color: transparent;">
      </div>
    </div>

    <!-- 3D Burger Anatomy Explorer Modal -->
    <div id="anatomy-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div class="w-full max-w-md bg-[#141417] border-t sm:border border-amber-500/30 rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-5 text-right">
        <div class="flex items-center justify-between pb-3 border-b border-white/[0.08] mb-4">
          <div class="flex items-center gap-2">
            <span class="text-xl">✨</span>
            <h2 class="text-sm font-black text-white">آناتومی و راز طعم آتیش برگر</h2>
          </div>
          <button id="close-anatomy-btn" class="w-7 h-7 rounded-full bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white">
            ${ICONS.close}
          </button>
        </div>

        <div class="mb-4 text-center">
          <div class="inline-block relative rounded-xl overflow-hidden border border-white/[0.1] shadow-lg max-h-48">
            <img src="/images/studio-atish-burger.webp" alt="برگر آتیش" class="w-full h-auto object-contain max-w-xs mx-auto" />
          </div>
        </div>

        <!-- Layer Selector Tabs -->
        <div class="grid grid-cols-3 sm:grid-cols-6 gap-1 mb-4" id="anatomy-layers-tabs">
          ${BURGER_LAYERS.map((layer, idx) => `
            <button 
              data-layer="${idx}" 
              class="anatomy-tab-btn p-1.5 rounded-xl border text-center text-xs font-bold transition ${
                idx === activeAnatomyLayer 
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300' 
                  : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
              }"
            >
              <div class="text-sm mb-0.5">${layer.icon}</div>
              <div class="truncate text-[9px]">لایه ${toPersianDigits(idx + 1)}</div>
            </button>
          `).join('')}
        </div>

        <!-- Layer Details Box -->
        <div id="anatomy-details-box" class="bg-[#1c1c22] border border-amber-500/20 rounded-xl p-3.5 mb-4">
          <div class="flex items-center gap-2 mb-1.5">
            <span id="anatomy-icon" class="text-xl">${BURGER_LAYERS[activeAnatomyLayer].icon}</span>
            <h3 id="anatomy-title" class="text-sm font-black text-amber-400">${BURGER_LAYERS[activeAnatomyLayer].title}</h3>
          </div>
          <p id="anatomy-desc" class="text-xs text-zinc-300 leading-relaxed font-light">
            ${BURGER_LAYERS[activeAnatomyLayer].desc}
          </p>
        </div>

        <button 
          id="anatomy-add-btn"
          class="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-black text-xs shadow-md shadow-orange-500/30 flex items-center justify-center gap-1.5"
        >
          ${ICONS.plus}
          <span>افزودن آتیش برگر به لیست سفارش</span>
        </button>
      </div>
    </div>

    <!-- iOS PWA Install Guide Modal -->
    <div id="ios-install-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4 transition-opacity">
      <div class="w-full max-w-md bg-[#18181c] border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl text-right">
        <div class="flex items-center justify-between pb-3 border-b border-white/[0.08] mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-[#0e0e10] border border-amber-500/30 p-1 shadow-md flex items-center justify-center">
              <img src="/icons/icon-192.png" alt="آیکون آتیش" class="w-full h-full object-contain" />
            </div>
            <h3 class="text-sm font-black text-white">راهنمای نصب در آیفون (iOS)</h3>
          </div>
          <button id="close-ios-modal-btn" class="w-7 h-7 rounded-full bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>
        <div class="space-y-3 mb-5 text-xs text-zinc-300">
          <div class="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <span class="w-6 h-6 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold flex-shrink-0 text-xs">۱</span>
            <p class="leading-relaxed">در پایین مرورگر Safari، دکمه اشتراک‌گذاری <strong class="text-white">Share (⎋)</strong> را بزنید.</p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <span class="w-6 h-6 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold flex-shrink-0 text-xs">۲</span>
            <p class="leading-relaxed">در منوی باز شده به پایین اسکرول کرده و گزینه <strong class="text-white">«Add to Home Screen» (افزودن به صفحه اصلی)</strong> را انتخاب کنید.</p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <span class="w-6 h-6 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold flex-shrink-0 text-xs">۳</span>
            <p class="leading-relaxed">در بالای صفحه روی گزینه <strong class="text-amber-400 font-bold">Add</strong> ضربه بزنید تا آیکون به صفحه اصلی گوشی اضافه شود.</p>
          </div>
        </div>
        <button id="confirm-ios-modal-btn" class="w-full py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-xs hover:bg-amber-500/30 transition">
          متوجه شدم
        </button>
      </div>
    </div>

    ${/* [DISABLED UNTIL FURTHER NOTICE - VIP 20% Surprise Offer & Hidden Cashier Modals]
    <!-- VIP 20% Surprise Offer Modal -->
    <div id="vip-offer-modal" class="fixed inset-0 z-50 hidden bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 transition-opacity">
      <div class="w-full max-w-md bg-[#141417] border-t sm:border border-amber-500/40 rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6 text-right">
        
        <!-- Modal Header -->
        <div class="flex items-center justify-between pb-3.5 border-b border-white/[0.08] mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-red-500 flex items-center justify-center text-black font-black text-sm shadow-md">
              ٪
            </div>
            <div>
              <h2 class="text-sm sm:text-base font-black text-white">کارت هدیه غافلگیری سرآشپز</h2>
              <span class="text-[10px] text-amber-400 font-medium">۲۰٪ تخفیف ویژه سفارش بعدی</span>
            </div>
          </div>
          <button id="close-vip-modal-btn" class="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition" aria-label="بستن">
            ✕
          </button>
        </div>

        <!-- Dynamic Container (Switches between Unclaimed & Active Ticket) -->
        <div id="vip-modal-content"></div>

      </div>
    </div>

    <!-- Hidden Cashier Verification Modal -->
    <div id="cashier-modal" class="fixed inset-0 z-50 hidden bg-black/90 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 transition-opacity">
      <div class="w-full max-w-md bg-[#16161a] border-t sm:border border-emerald-500/40 rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6 text-right">
        <div class="flex items-center justify-between pb-3.5 border-b border-white/[0.08] mb-4">
          <div class="flex items-center gap-2">
            <span class="text-lg">🛡️</span>
            <div>
              <h3 class="text-sm font-black text-white">پنل صندوق‌دار | تایید کد تخفیف ۲۰٪</h3>
              <span class="text-[10px] text-emerald-400">سیستم تایید اختصاصی پرسنل آتیش</span>
            </div>
          </div>
          <button id="close-cashier-modal-btn" class="w-7 h-7 rounded-full bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>
        
        <div id="cashier-modal-body"></div>
      </div>
    </div>
    */ ''}

    <!-- Interactive 3-Card Mystery Pick Modal (Dark-Luxury Borderless Studio UI) -->
    <div id="spin-wheel-modal" class="fixed inset-0 z-50 hidden bg-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4 transition-opacity">
      <div class="w-full max-w-md bg-[#16161b] rounded-t-[30px] sm:rounded-[30px] max-h-[94vh] overflow-y-auto shadow-[0_32px_70px_-16px_rgba(0,0,0,0.92)] p-5 sm:p-6 text-right select-none">
        <!-- Minimal Borderless Modal Header -->
        <div class="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="text-base sm:text-lg font-black text-white tracking-tight">کارت شانس امروز</h2>
            <span class="text-[11px] text-zinc-400 font-medium">یکی از ۳ کارت را انتخاب کن · ۵٪ یا ۱۰٪ تخفیف</span>
          </div>
          <div class="flex items-center gap-1.5 flex-shrink-0">
            <button id="spin-sound-toggle-btn" type="button" class="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer" aria-label="صدای کارت شانس" title="صدا روشن/خاموش">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
            </button>
            <button id="close-spin-modal-btn" type="button" class="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-90 flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer" aria-label="بستن">
              ${ICONS.close}
            </button>
          </div>
        </div>

        <!-- 3-Card Mystery Pick Stage -->
        <div class="studio-modal-stage rounded-3xl px-2.5 py-5">
          <div id="mystery-cards-grid" class="grid grid-cols-3 gap-2.5 sm:gap-3"></div>
        </div>

        <!-- Product Prize Showcase / Result Area -->
        <div id="spin-wheel-result" class="mt-4"></div>
      </div>
    </div>

    <!-- Toast Notification -->
    <div id="toast-notification" class="fixed top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none opacity-0 -translate-y-4 bg-emerald-500 text-white font-black text-xs px-3.5 py-2 rounded-xl shadow-xl flex items-center gap-1.5">
      <span>✓</span>
      <span id="toast-text">به لیست سفارش اضافه شد</span>
    </div>
  `;

  setupEventListeners();
  renderMenuItems();
}

function updateTrayUI(changedKey = null) {
  const count = getTrayTotalCount();
  
  const headerBadge = document.getElementById('header-tray-badge');
  if (headerBadge) {
    headerBadge.textContent = toPersianDigits(count);
    headerBadge.classList.toggle('hidden', count === 0);
  }

  const floatingBar = document.getElementById('floating-tray-bar');
  const floatingCount = document.getElementById('floating-tray-count');
  const floatingTotal = document.getElementById('floating-tray-total');
  const totalPrice = getTrayTotalPrice();
  if (floatingBar && floatingCount) {
    floatingCount.textContent = toPersianDigits(count);
    if (floatingTotal) {
      floatingTotal.textContent = totalPrice > 0 ? formatPrice(totalPrice) : '';
    }
    floatingBar.classList.toggle('hidden', count === 0);
  }

  const mascot = document.getElementById('atish-mascot-greeting');
  if (mascot) {
    if (count > 0) {
      mascot.style.bottom = 'calc(140px + env(safe-area-inset-bottom, 0px))';
    } else {
      mascot.style.bottom = '';
    }
  }

  const navBadge = document.getElementById('nav-tray-badge');
  if (navBadge) {
    navBadge.textContent = toPersianDigits(count);
    navBadge.classList.toggle('hidden', count === 0);
  }

  const syncCardCounter = (item) => {
    const c = getItemTrayCount(item);
    const singleAddBtn = document.getElementById(`card-add-single-${item.id}`);
    const stepperEl = document.getElementById(`card-stepper-${item.id}`);
    const stepperVal = document.getElementById(`card-stepper-val-${item.id}`);

    if (singleAddBtn && stepperEl) {
      if (c > 0) {
        singleAddBtn.classList.add('hidden');
        singleAddBtn.classList.remove('flex');
        stepperEl.classList.remove('hidden');
        stepperEl.classList.add('inline-flex');
        if (stepperVal) stepperVal.textContent = toPersianDigits(c);
      } else {
        stepperEl.classList.add('hidden');
        stepperEl.classList.remove('inline-flex');
        singleAddBtn.classList.remove('hidden');
        singleAddBtn.classList.add('flex');
      }
    }
  };

  if (changedKey) {
    const baseId = String(changedKey).split(':')[0];
    const targetItem = menuData.items?.find(i => i.id === baseId);
    if (targetItem) {
      syncCardCounter(targetItem);
      return;
    }
  }

  menuData.items?.forEach(syncCardCounter);
}

function showToast(text) {
  const toast = document.getElementById('toast-notification');
  const toastText = document.getElementById('toast-text');
  if (!toast || !toastText) return;

  toastText.textContent = text;
  toast.classList.remove('opacity-0', '-translate-y-4');
  toast.classList.add('opacity-100', 'translate-y-0');

  setTimeout(() => {
    toast.classList.add('opacity-0', '-translate-y-4');
    toast.classList.remove('opacity-100', 'translate-y-0');
  }, 2200);
}

function setupEventListeners() {
  const toggleSearchBtn = document.getElementById('toggle-search-btn');
  const searchContainer = document.getElementById('search-container');
  const searchInput = document.getElementById('menu-search-input');
  const clearBtn = document.getElementById('clear-search-btn');
  const desktopSearchInput = document.getElementById('desktop-search-input');
  const desktopClearBtn = document.getElementById('clear-desktop-search-btn');

  function updateSearchUI(query, shouldScroll = false) {
    searchQuery = query;
    if (desktopSearchInput) {
      desktopSearchInput.value = query;
      if (desktopClearBtn) desktopClearBtn.classList.toggle('hidden', query.length === 0);
    }
    if (searchInput) {
      searchInput.value = query;
      if (clearBtn) clearBtn.classList.toggle('hidden', query.length === 0);
    }
    renderMenuItems();

    if (shouldScroll && query.length > 0) {
      const menuSec = document.getElementById('categories-bar');
      if (menuSec) {
        const rect = menuSec.getBoundingClientRect();
        if (rect.top > 250 || rect.bottom < 0) {
          menuSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }

  function clearAllSearch() {
    updateSearchUI('', false);
  }

  if (toggleSearchBtn && searchContainer) {
    toggleSearchBtn.addEventListener('click', () => {
      searchActive = !searchActive;
      searchContainer.classList.toggle('hidden', !searchActive);
      if (searchActive && searchInput) {
        searchInput.focus();
        const menuSec = document.getElementById('categories-bar');
        if (menuSec) menuSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  if (desktopSearchInput) {
    desktopSearchInput.addEventListener('input', (e) => {
      updateSearchUI(e.target.value.trim(), true);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      updateSearchUI(e.target.value.trim(), true);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => clearAllSearch());
  }

  if (desktopClearBtn) {
    desktopClearBtn.addEventListener('click', () => clearAllSearch());
  }

  const catBarEl = document.getElementById('category-bar');
  const catButtons = Array.from(document.querySelectorAll('.cat-btn'));
  const catBtnMap = new Map(catButtons.map(b => [b.dataset.category, b]));
  let scrollSpyLockUntil = 0;

  // Scroll ONLY the horizontal category bar (read geometry BEFORE class writes so zero forced sync layout!)
  const centerCategoryPillHorizontally = (activeBtn) => {
    if (!catBarEl || !activeBtn) return;
    const barRect = catBarEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const delta = (btnRect.left + btnRect.width / 2) - (barRect.left + barRect.width / 2);
    if (Math.abs(delta) > 16) {
      catBarEl.scrollTo({ left: catBarEl.scrollLeft + delta, behavior: 'smooth' });
    }
  };

  const setActiveCategoryPill = (catId, { scrollPill = true } = {}) => {
    if (!catId || catId === currentCategory) return;
    const prevBtn = catBtnMap.get(currentCategory);
    const nextBtn = catBtnMap.get(catId);
    currentCategory = catId;
    // Read horizontal pill offset BEFORE mutating classes (prevents forced synchronous reflow on Android/older iOS)
    if (scrollPill && nextBtn) {
      centerCategoryPillHorizontally(nextBtn);
    }
    if (prevBtn) prevBtn.classList.remove('cat-btn-active');
    if (nextBtn) nextBtn.classList.add('cat-btn-active');
  };

  const stickyNavEl = document.querySelector('.sticky-category-nav');
  const heroSecEl = document.querySelector('.atish-seamless-hero');
  const headerEl = document.querySelector('header.glass-header');
  const menuContainerEl = document.getElementById('menu-container');
  let cachedHeroH = heroSecEl ? heroSecEl.offsetHeight : 220;
  let cachedHeaderH = headerEl ? headerEl.offsetHeight : 64;
  let cachedDocHeight = document.documentElement.scrollHeight;
  let cachedSectionOffsets = [];
  let isStickyCompact = false;

  // Measure section positions ONCE on layout changes (zero getBoundingClientRect/scrollHeight reads during scroll!)
  const refreshScrollMetrics = () => {
    cachedHeroH = heroSecEl ? heroSecEl.offsetHeight : 220;
    cachedHeaderH = headerEl ? headerEl.offsetHeight : 64;
    cachedDocHeight = document.documentElement.scrollHeight;
    const scrollY = window.scrollY;
    const secs = Array.from(document.querySelectorAll('#menu-container > section[id^="sec-"]'));
    cachedSectionOffsets = secs.map(sec => ({
      id: sec.id.replace(/^sec-/, ''),
      top: sec.getBoundingClientRect().top + scrollY
    }));
  };
  window.addEventListener('resize', refreshScrollMetrics, { passive: true });
  window.addEventListener('load', refreshScrollMetrics, { once: true });
  if (typeof ResizeObserver !== 'undefined' && menuContainerEl) {
    let roTimer = 0;
    const ro = new ResizeObserver(() => {
      clearTimeout(roTimer);
      roTimer = window.setTimeout(refreshScrollMetrics, 120);
    });
    ro.observe(menuContainerEl);
  }

  const syncStickyCompactState = (y) => {
    if (!stickyNavEl) return;
    const enterY = Math.max(140, cachedHeroH + 8);
    const exitY = Math.max(60, enterY - 64);
    if (!isStickyCompact && y >= enterY) {
      isStickyCompact = true;
      stickyNavEl.classList.add('is-stuck');
    } else if (isStickyCompact && y <= exitY) {
      isStickyCompact = false;
      stickyNavEl.classList.remove('is-stuck');
    }
  };

  const getStickyStackOffset = () => {
    const compactNavH = 58;
    return Math.round(cachedHeaderH + compactNavH + 12);
  };

  catButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (searchQuery) {
        clearAllSearch();
      }
      if (activeQuickFilter !== 'all') {
        activeQuickFilter = 'all';
        renderMenuItems();
      }

      const targetCat = btn.dataset.category;
      scrollSpyLockUntil = Date.now() + 850;
      setActiveCategoryPill(targetCat, { scrollPill: true });

      const targetSec = document.getElementById(`sec-${targetCat}`);
      if (targetSec) {
        const offset = getStickyStackOffset();
        const elementPosition = targetSec.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.max(0, elementPosition - offset), behavior: 'smooth' });
      }
    });
  });

  // Bidirectional Scroll-Spy + Adaptive Slim Sticky Category Bar (ZERO DOM layout reads per scroll frame!)
  let scrollSpyTicking = false;
  const updateScrollSpy = () => {
    scrollSpyTicking = false;
    const y = window.scrollY;
    const shouldCheckSpy = !searchQuery && Date.now() >= scrollSpyLockUntil && cachedSectionOffsets.length > 0;
    let nextActiveId = null;

    if (shouldCheckSpy) {
      const nearBottom = window.innerHeight + y >= cachedDocHeight - 40;
      if (nearBottom) {
        nextActiveId = cachedSectionOffsets[cachedSectionOffsets.length - 1].id;
      } else {
        const triggerDocY = y + getStickyStackOffset() + 36;
        nextActiveId = cachedSectionOffsets[0].id;
        for (let i = 0; i < cachedSectionOffsets.length; i++) {
          if (cachedSectionOffsets[i].top <= triggerDocY) {
            nextActiveId = cachedSectionOffsets[i].id;
          } else {
            break;
          }
        }
      }
    }

    // Perform ALL DOM writes AFTER all reads so the browser never triggers a forced synchronous layout!
    if (nextActiveId) {
      setActiveCategoryPill(nextActiveId, { scrollPill: true });
    }
    syncStickyCompactState(y);
  };

  // Defer initial metric capture until menu sections are rendered
  requestAnimationFrame(() => {
    refreshScrollMetrics();
    syncStickyCompactState(window.scrollY);
  });

  window.addEventListener('scroll', () => {
    if (!scrollSpyTicking) {
      scrollSpyTicking = true;
      requestAnimationFrame(updateScrollSpy);
    }
  }, { passive: true });

  const openTrayBtn = document.getElementById('open-tray-btn');
  const floatingTrayBar = document.getElementById('floating-tray-bar');
  const trayModal = document.getElementById('tray-modal');

  const openTrayModal = () => {
    renderTrayModal();
    trayModal?.classList.remove('hidden');
  };

  openTrayBtn?.addEventListener('click', openTrayModal);
  floatingTrayBar?.addEventListener('click', openTrayModal);

  // Dedicated Location, Map & Contact Endpoint (#info)
  const infoModal = document.getElementById('info-modal');
  const openInfoModal = () => {
    if (!infoModal) return;
    infoModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (window.location.hash !== '#info') {
      history.replaceState(null, '', '#info');
    }
  };
  const closeInfoModal = () => {
    if (!infoModal) return;
    infoModal.classList.add('hidden');
    document.body.style.overflow = '';
    if (window.location.hash === '#info') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };
  ['open-info-btn', 'hero-info-btn', 'hero-catering-link', 'footer-info-btn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', openInfoModal);
  });
  document.getElementById('close-info-modal-btn')?.addEventListener('click', closeInfoModal);
  infoModal?.addEventListener('click', (e) => {
    if (e.target === infoModal) closeInfoModal();
  });
  if (window.location.hash === '#info') {
    openInfoModal();
  }

  // Live updater for restaurant open/closed status based on Iran standard time
  setInterval(() => {
    const badgeEl = document.getElementById('restaurant-status-badge');
    const textEl = document.getElementById('restaurant-status-text');
    const dotEl = document.getElementById('restaurant-status-dot');
    const headerDot = document.getElementById('header-status-dot');
    if (badgeEl && textEl && dotEl) {
      const st = getRestaurantOpenStatus();
      badgeEl.className = 'inline-flex items-center gap-1.5 text-zinc-100 font-semibold';
      badgeEl.title = st.tooltip;
      dotEl.className = `w-1.5 h-1.5 rounded-full ${st.dotClass}`;
      textEl.textContent = st.text;
      if (headerDot) {
        headerDot.className = `w-2 h-2 rounded-full ${st.dotClass} flex-shrink-0`;
        headerDot.title = st.text;
      }
    }
  }, 30000);

  // Defer seasonal holiday intros (Valentine, Nowruz, Yalda) until AFTER initial paint (flame intro removed!)
  const startOpeningIntro = () => {
  const canPlayIntro =
    (typeof navigator === 'undefined' || navigator.onLine !== false) &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  if (canPlayIntro && christmasState.isValentine) {
    setTimeout(() => {
      document.getElementById('valentine-intro-stage')?.remove();

      const stage = document.createElement('div');
      stage.id = 'valentine-intro-stage';
      stage.className = 'val-cupid-stage';
      stage.setAttribute('aria-hidden', 'true');

      const trailColors = ['#f472b6', '#c084fc', '#ec4899', '#fbcfe8', '#a855f7'];
      // 18 hearts blooming along the diagonal Cupid's Arrow flight path (bottom-left -> top-right)
      const trailHtml = Array.from({ length: 18 }, (_, i) => {
        const progress = (i + 0.6) / 18;
        const tx = Math.round(6 + progress * 88);
        const ty = Math.round(90 - progress * 82 + ((i % 3) - 1) * 4);
        const ts = 14 + (i % 4) * 5;
        const tdelay = (0.14 + progress * 1.92).toFixed(2);
        const tdur = (1.15 + (i % 3) * 0.2).toFixed(2);
        const tdx = (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 6);
        const trot = (i % 2 === 0 ? 1 : -1) * (14 + (i % 3) * 10);
        const col = trailColors[i % trailColors.length];
        return `
          <span class="val-trail-heart" style="--tx:${tx}%; --ty:${ty}%; --ts:${ts}px; --tdelay:${tdelay}s; --tdur:${tdur}s; --tdx:${tdx}px; --trot:${trot}deg; color:${col};">
            <svg viewBox="0 0 24 22" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
          </span>
        `;
      }).join('');

      // Sleek Glowing Cupid's Arrow SVG (solid gradient shaft rect + heart arrowhead + violet-pink feathers)
      const arrowSvg = `
        <svg class="val-cupid-arrow" viewBox="0 0 240 60" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="cupid-shaft" gradientUnits="userSpaceOnUse" x1="26" y1="30" x2="206" y2="30">
              <stop offset="0%" stop-color="#c084fc"/>
              <stop offset="48%" stop-color="#f9a8d4"/>
              <stop offset="100%" stop-color="#fde68a"/>
            </linearGradient>
          </defs>
          <!-- Feathered tail -->
          <path d="M10 30 L38 12 L56 12 L34 30 L56 48 L38 48 Z" fill="#c084fc" opacity="0.95"/>
          <path d="M26 30 L50 17 L64 17 L44 30 L64 43 L50 43 Z" fill="#f472b6" opacity="0.92"/>
          <!-- Solid gleaming arrow shaft (rect so SVG gradient renders crisp!) -->
          <rect x="26" y="27" width="178" height="6" rx="3" fill="url(#cupid-shaft)"/>
          <rect x="34" y="28.3" width="166" height="1.6" rx="0.8" fill="#ffffff" opacity="0.55"/>
          <!-- Heart-shaped arrowhead -->
          <path d="M236 30 C223 21 213 9 200 13 C191 16 191 26 200 30 C191 34 191 44 200 47 C213 51 223 39 236 30 Z" fill="#ec4899" stroke="#fbcfe8" stroke-width="1.8"/>
        </svg>
      `;

      stage.innerHTML = `${trailHtml}${arrowSvg}`;
      document.body.appendChild(stage);

      const cleanupTimer = setTimeout(() => {
        stage.remove();
      }, 3600);

      window.addEventListener('offline', () => {
        clearTimeout(cleanupTimer);
        stage.remove();
      }, { once: true });
    }, 350);
  } else if (canPlayIntro && christmasState.isNowruz) {
    // Luxury Nowruz Persian Turquoise & Gold Ring Ignition — matches Fire Intro rhythm, 100% GPU, ~3.0s
    document.getElementById('nowruz-intro-stage')?.remove();

    const stage = document.createElement('div');
    stage.id = 'nowruz-intro-stage';
    stage.className = 'nowruz-ring-stage';
    stage.setAttribute('aria-hidden', 'true');

    const petalSvg = `<svg viewBox="0 0 18 22" fill="none"><path d="M9 1C13.5 4.5 16 10 14 16C12.5 19.5 9 21 9 21C9 21 5.5 19.5 4 16C2 10 4.5 4.5 9 1Z" fill="url(#np-g)"/><defs><radialGradient id="np-g" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#fce7f3"/><stop offset="60%" stop-color="#f472b6"/><stop offset="100%" stop-color="#db2777"/></radialGradient></defs></svg>`;

    // Gentle 360-degree burst of cherry blossom petals expanding from center
    const petalsHtml = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2 + (i % 3) * 0.14;
      const dist = 120 + (i % 4) * 52;
      const dx = Math.round(Math.cos(angle) * dist);
      const dy = Math.round(Math.sin(angle) * dist - 24);
      const s = 11 + (i % 4) * 3;
      const rot = (i % 2 === 0 ? 1 : -1) * (110 + (i % 5) * 36);
      const delay = (0.28 + (i % 4) * 0.08).toFixed(2);
      const dur = (1.85 + (i % 3) * 0.25).toFixed(2);
      return `<span class="nowruz-ring-petal" style="--pdx:${dx}px; --pdy:${dy}px; --ps:${s}px; --prot:${rot}deg; --pdelay:${delay}s; --pdur:${dur}s;">${petalSvg}</span>`;
    }).join('');

    // Rising Persian turquoise & champagne-gold sparks
    const sparkColors = ['#2dd4bf', '#5eead4', '#fde68a', '#fbbf24', '#f9a8d4'];
    const sparksHtml = Array.from({ length: 20 }, (_, i) => {
      const left = Math.round(6 + ((i * 37) % 88));
      const size = 2.5 + (i % 4) * 1.3;
      const drift = (i % 2 === 0 ? 1 : -1) * (16 + (i % 5) * 12);
      const delay = ((i % 7) * 0.15).toFixed(2);
      const dur = (1.95 + (i % 4) * 0.28).toFixed(2);
      const col = sparkColors[i % sparkColors.length];
      return `<span class="atish-fire-ember" style="--ex:${left}%; --es:${size}px; --edx:${drift}px; --edelay:${delay}s; --edur:${dur}s; --ec:${col};"></span>`;
    }).join('');

    stage.innerHTML = `
      <div class="nowruz-ring-veil"></div>
      <div class="nowruz-ring-glow-floor"></div>
      <div class="atish-fire-embers">${sparksHtml}</div>
      <div class="atish-fire-core">
        <div class="nowruz-ring-aura"></div>
        <div class="nowruz-ring-circle nowruz-ring-1"></div>
        <div class="nowruz-ring-circle nowruz-ring-2"></div>
        <div class="nowruz-ring-petals">${petalsHtml}</div>
        <img src="${logoImg}" alt="" class="atish-fire-logo" draggable="false" />
        <div class="nowruz-ring-title">نوروزتان پیروز</div>
        <div class="nowruz-ring-wordmark" dir="ltr">ATISH</div>
      </div>
    `;
    document.body.appendChild(stage);

    const cleanupTimer = setTimeout(() => {
      stage.remove();
    }, 3300);

    window.addEventListener('offline', () => {
      clearTimeout(cleanupTimer);
      stage.remove();
    }, { once: true });
  } else if (canPlayIntro && christmasState.isYalda) {
    setTimeout(() => {
      document.getElementById('yalda-pomegranate-boom')?.remove();

      const stage = document.createElement('div');
      stage.id = 'yalda-pomegranate-boom';
      stage.className = 'yalda-boom-stage';
      stage.setAttribute('aria-hidden', 'true');

      const seedSvg = `<svg viewBox="0 0 18 22" fill="none"><path d="M9 1C9 1 16.5 9.2 16.5 14.2C16.5 18.4 13.1 21 9 21C4.9 21 1.5 18.4 1.5 14.2C1.5 9.2 9 1 9 1Z" fill="url(#ys-g)"/><ellipse cx="6.8" cy="12.5" rx="1.9" ry="3.3" transform="rotate(-16 6.8 12.5)" fill="#ffe4e6" opacity="0.65"/><defs><radialGradient id="ys-g" cx="35%" cy="30%" r="72%"><stop offset="0%" stop-color="#fb7185"/><stop offset="55%" stop-color="#e11d48"/><stop offset="100%" stop-color="#881337"/></radialGradient></defs></svg>`;

      // 20 glossy ruby pomegranate seeds bursting 360 degrees
      const seedsHtml = Array.from({ length: 20 }, (_, i) => {
        const angle = (i / 20) * Math.PI * 2 + (i % 3) * 0.14;
        const dist = 105 + (i % 4) * 44;
        const dx = Math.round(Math.cos(angle) * dist);
        const dy = Math.round(Math.sin(angle) * dist - 34);
        const s = 11 + (i % 4) * 3;
        const h = Math.round(s * 1.24);
        const rot = (i % 2 === 0 ? 1 : -1) * (120 + (i % 5) * 45);
        const dur = (0.78 + (i % 4) * 0.09).toFixed(2);
        const delay = (1.23 + (i % 3) * 0.025).toFixed(3);
        return `<span class="yalda-splash-seed" style="--sdx:${dx}px; --sdy:${dy}px; --ss:${s}px; --sh:${h}px; --srot:${rot}deg; --sdur:${dur}s; --sdelay:${delay}s;">${seedSvg}</span>`;
      }).join('');

      // 14 ruby juice & gold sparkle droplets
      const dropColors = ['#e11d48', '#f43f5e', '#be123c', '#fbbf24', '#fda4af'];
      const dropsHtml = Array.from({ length: 14 }, (_, i) => {
        const angle = ((i + 0.5) / 14) * Math.PI * 2;
        const dist = 80 + (i % 3) * 52;
        const dx = Math.round(Math.cos(angle) * dist);
        const dy = Math.round(Math.sin(angle) * dist - 28);
        const s = 5 + (i % 4) * 2;
        const dur = (0.68 + (i % 3) * 0.08).toFixed(2);
        const delay = (1.24 + (i % 3) * 0.02).toFixed(3);
        const col = dropColors[i % dropColors.length];
        return `<span class="yalda-splash-drop" style="--sdx:${dx}px; --sdy:${dy}px; --ss:${s}px; --sc:${col}; --sdur:${dur}s; --sdelay:${delay}s;"></span>`;
      }).join('');

      // Sculpted 3D ruby pomegranate fruit SVG
      const fruitSvg = `
        <svg class="yalda-pom-fruit" viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="yalda-fruit-body" cx="34%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#fb7185"/>
              <stop offset="28%" stop-color="#e11d48"/>
              <stop offset="72%" stop-color="#9f1239"/>
              <stop offset="100%" stop-color="#4c0519"/>
            </radialGradient>
            <linearGradient id="yalda-crown-g" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#e11d48"/>
              <stop offset="100%" stop-color="#7f1d1d"/>
            </linearGradient>
          </defs>
          <!-- Crown / Calyx -->
          <path d="M55 34 L50 16 L62 25 L70 11 L78 25 L90 16 L85 34 Z" fill="url(#yalda-crown-g)" stroke="#fbbf24" stroke-width="1.6" stroke-linejoin="round"/>
          <!-- Main glossy ruby fruit body -->
          <path d="M70 30 C102 30 120 52 120 80 C120 109 98 128 70 128 C42 128 20 109 20 80 C20 52 38 30 70 30 Z" fill="url(#yalda-fruit-body)" stroke="#fbbf24" stroke-width="2" stroke-opacity="0.65"/>
          <!-- Glossy specular highlight -->
          <ellipse cx="48" cy="60" rx="14" ry="22" transform="rotate(-24 48 60)" fill="#ffe4e6" opacity="0.34"/>
          <ellipse cx="43" cy="52" rx="5" ry="9" transform="rotate(-24 43 52)" fill="#ffffff" opacity="0.55"/>
          <!-- Subtle ruby crack lines glowing right before explosion -->
          <path d="M70 46 L66 64 L78 76 L72 95" stroke="#fde047" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
          <path d="M78 76 L92 84" stroke="#fde047" stroke-width="1.4" stroke-linecap="round" opacity="0.45"/>
        </svg>
      `;

      stage.innerHTML = `
        <div class="yalda-boom-core">
          <div class="yalda-boom-ring"></div>
          ${dropsHtml}
          ${seedsHtml}
          ${fruitSvg}
        </div>
      `;
      document.body.appendChild(stage);

      const cleanupTimer = setTimeout(() => {
        stage.remove();
      }, 2450);

      window.addEventListener('offline', () => {
        clearTimeout(cleanupTimer);
        stage.remove();
      }, { once: true });
    }, 350);
  } else if (canPlayIntro && christmasState.isActive && christmasState.isNewYearEve) {
    // Golden Midnight Fireworks Canvas Intro (Dec 31 – Jan 2 & ?theme=newyear)
    launchHolidayFireworks({
      showBanner: true,
      yearLabel: toPersianDigits(christmasState.targetNewYear),
      titleText: `سال نو ${toPersianDigits(christmasState.targetNewYear)} مبارک`,
      subText: `HAPPY NEW YEAR · ATISH`,
      durationMs: 3400
    });
  } else if (canPlayIntro && christmasState.isActive) {
    // True Velvet-Crimson Red Christmas Ornament & Snowfall Intro (0 KB, 60fps CSS GPU — 100% Distinct from Nowruz!)
    document.getElementById('xmas-intro-stage')?.remove();

    const stage = document.createElement('div');
    stage.id = 'xmas-intro-stage';
    stage.className = 'xmas-winter-stage';
    stage.setAttribute('aria-hidden', 'true');

    const flakeSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/></svg>`;

    // 18 drifting crisp white snowflakes across deep velvet ruby-red backdrop
    const flakesHtml = Array.from({ length: 18 }, (_, i) => {
      const left = Math.round(4 + ((i * 39) % 92));
      const size = 9 + (i % 4) * 4;
      const drift = (i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 12);
      const delay = ((i % 7) * 0.14).toFixed(2);
      const dur = (2.0 + (i % 4) * 0.25).toFixed(2);
      return `<span class="xmas-intro-flake" style="--fx:${left}%; --fs:${size}px; --fdx:${drift}px; --fdelay:${delay}s; --fdur:${dur}s; color:rgba(255,255,255,0.88);">${flakeSvg}</span>`;
    }).join('');

    // Glossy 3D Velvet Ruby-Red & Gold Christmas Bauble Ornament hanging from top golden cord
    const ornamentSvg = `
      <svg class="xmas-bauble-svg" viewBox="0 0 120 132" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="xmasBaubleRed" cx="34%" cy="30%" r="68%">
            <stop offset="0%" stop-color="#ff6b6b"/>
            <stop offset="30%" stop-color="#dc2626"/>
            <stop offset="72%" stop-color="#991b1b"/>
            <stop offset="100%" stop-color="#450a0a"/>
          </radialGradient>
          <linearGradient id="xmasGoldCap" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fef3c7"/>
            <stop offset="50%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#92400e"/>
          </linearGradient>
        </defs>
        <circle cx="60" cy="11" r="7" stroke="url(#xmasGoldCap)" stroke-width="3"/>
        <rect x="47" y="17" width="26" height="14" rx="4" fill="url(#xmasGoldCap)"/>
        <circle cx="60" cy="78" r="48" fill="url(#xmasBaubleRed)" stroke="rgba(254,243,199,0.38)" stroke-width="1.5"/>
        <path d="M16 74 Q60 92 104 74" stroke="url(#xmasGoldCap)" stroke-width="2.4" stroke-opacity="0.72" fill="none"/>
        <path d="M16 84 Q60 102 104 84" stroke="url(#xmasGoldCap)" stroke-width="1.2" stroke-opacity="0.45" fill="none"/>
        <ellipse cx="42" cy="56" rx="11" ry="18" transform="rotate(-24 42 56)" fill="#ffffff" opacity="0.30"/>
        <ellipse cx="37" cy="48" rx="4" ry="7" transform="rotate(-24 37 48)" fill="#ffffff" opacity="0.58"/>
      </svg>
    `;

    stage.innerHTML = `
      <div class="xmas-winter-veil"></div>
      <div class="xmas-winter-bokeh" aria-hidden="true"></div>
      <div class="xmas-intro-snow">${flakesHtml}</div>
      <div class="xmas-hanger-wrap">
        <div class="xmas-gold-cord"></div>
        <div class="xmas-bauble-holder">
          ${ornamentSvg}
          <img src="${logoImg}" alt="" class="xmas-bauble-logo" draggable="false" />
        </div>
        <div class="xmas-winter-title">کریسمس مبارک</div>
        <div class="xmas-winter-sub" dir="ltr">MERRY CHRISTMAS · ATISH</div>
      </div>
    `;
    document.body.appendChild(stage);

    const cleanupTimer = setTimeout(() => {
      stage.remove();
    }, 3100);

    window.addEventListener('offline', () => {
      clearTimeout(cleanupTimer);
      stage.remove();
    }, { once: true });
  } else if (canPlayIntro) {
    // Cinema-Grade Real Procedural Canvas Fire & Sparks Intro (Normal & Christmas) — ~3.3s, 60fps, zero extra assets
    document.getElementById('atish-fire-intro')?.remove();

    const stage = document.createElement('div');
    stage.id = 'atish-fire-intro';
    stage.className = 'atish-fire-stage';
    stage.setAttribute('aria-hidden', 'true');

    stage.innerHTML = `
      <div class="atish-fire-veil"></div>
      <canvas class="atish-fire-canvas" aria-hidden="true"></canvas>
      <div class="atish-fire-core">
        <img src="${logoImg}" alt="" class="atish-fire-logo" draggable="false" />
        <div class="atish-fire-wordmark" dir="ltr">ATISH</div>
      </div>
    `;
    document.body.classList.add('atish-intro-active');
    document.body.appendChild(stage);

    const canvas = stage.querySelector('.atish-fire-canvas');
    let rafId = 0;
    let stopped = false;

    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      document.body.classList.remove('atish-intro-active');
      stage.remove();
    };

    if (canvas && canvas.getContext) {
      const ctx = canvas.getContext('2d', { alpha: true });
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(480, window.innerHeight);
      const isMobile = vw < 640;
      // 0.75x DPR on mobile cuts canvas fill-rate by ~44% with bilinear smoothing
      const dpr = isMobile ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);

      // Lean thermal advection grid on mobile (64x72 = 46% fewer pixels, equally smooth!)
      const FW = isMobile ? 64 : 120;
      const FH = isMobile ? 72 : 100;
      const fireBuf = new Uint8Array(FW * FH);
      const offCanvas = document.createElement('canvas');
      offCanvas.width = FW;
      offCanvas.height = FH;
      const offCtx = offCanvas.getContext('2d');
      const imgData = offCtx.createImageData(FW, FH);
      const pixels32 = new Uint32Array(imgData.data.buffer);

      // Precomputed random noise table (eliminates ~17,000 Math.random() calls per tick!)
      const RND_MASK = 4095;
      const rndTable = new Float32Array(RND_MASK + 1);
      for (let i = 0; i <= RND_MASK; i++) rndTable[i] = Math.random();
      let rndIdx = 0;

      // Precompute static per-column curves ONCE
      const nxArr = new Float32Array(FW);
      const centerCrestArr = new Float32Array(FW);
      const centerBoostArr = new Float32Array(FW);
      const edgeFadeArr = new Float32Array(FW);
      for (let x = 0; x < FW; x++) {
        const nx = x / (FW - 1);
        const distCenter = Math.abs(nx - 0.5) * 2;
        nxArr[x] = nx;
        centerCrestArr[x] = Math.exp(-distCenter * distCenter * 2.8);
        centerBoostArr[x] = 1 - Math.exp(-distCenter * distCenter * 3.2) * 0.34;
        edgeFadeArr[x] = Math.max(0.28, 1 - Math.pow(distCenter, 2.4) * 0.72);
      }

      // Physically inspired blackbody flame palette packed as 32-bit ABGR for 4x faster pixel fill
      const palette32 = new Uint32Array(256);
      const stops = [
        [0, 0, 0, 0, 0],
        [24, 28, 3, 0, 0],
        [58, 138, 16, 2, 165],
        [102, 218, 48, 5, 232],
        [152, 252, 122, 18, 250],
        [202, 255, 206, 60, 255],
        [236, 255, 246, 190, 255],
        [255, 255, 255, 245, 255],
      ];
      for (let i = 0; i < 256; i++) {
        let s0 = stops[0];
        let s1 = stops[stops.length - 1];
        for (let k = 0; k < stops.length - 1; k++) {
          if (i >= stops[k][0] && i <= stops[k + 1][0]) {
            s0 = stops[k];
            s1 = stops[k + 1];
            break;
          }
        }
        const span = Math.max(1, s1[0] - s0[0]);
        const f = (i - s0[0]) / span;
        const r = Math.round(s0[1] + (s1[1] - s0[1]) * f);
        const g = Math.round(s0[2] + (s1[2] - s0[2]) * f);
        const b = Math.round(s0[3] + (s1[3] - s0[3]) * f);
        const a = Math.round(s0[4] + (s1[4] - s0[4]) * f);
        palette32[i] = ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
      }

      // Incandescent rising sparks & ember streaks
      const maxSparks = isMobile ? 28 : 56;
      const sparks = [];
      const spawnSpark = (burst = false) => {
        const spread = burst ? 0.52 : 0.82;
        const x = vw * (0.5 + (Math.random() - 0.5) * spread);
        const y = vh * (0.88 + Math.random() * 0.16);
        const speedY = -(burst ? 260 + Math.random() * 340 : 150 + Math.random() * 260);
        const vx = (Math.random() - 0.5) * (burst ? 140 : 75);
        sparks.push({
          x,
          y,
          vx,
          vy: speedY,
          size: 1.3 + Math.random() * 2.5,
          life: 0,
          maxLife: 0.9 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          freq: 3 + Math.random() * 4.5,
          sway: 24 + Math.random() * 56,
          hot: Math.random(),
        });
      };

      for (let i = 0; i < (isMobile ? 14 : 24); i++) spawnSpark(true);

      let startTs = 0;
      let lastTs = 0;
      let simAcc = 0;
      const SIM_STEP = isMobile ? (1 / 34) : (1 / 42);

      const stepFire = (tSec) => {
        let fuel = 0;
        if (tSec < 0.35) {
          fuel = Math.min(1, tSec / 0.28);
        } else if (tSec < 1.82) {
          fuel = 1;
        } else if (tSec < 2.25) {
          fuel = Math.max(0, 1 - (tSec - 1.82) / 0.43);
        }

        const baseRow = (FH - 1) * FW;
        const baseRow2 = (FH - 2) * FW;
        for (let x = 0; x < FW; x++) {
          if (fuel <= 0.01) {
            fireBuf[baseRow + x] = 0;
            fireBuf[baseRow2 + x] = Math.max(0, fireBuf[baseRow2 + x] - 32);
            continue;
          }
          const nx = nxArr[x];
          const wave1 = 0.5 + 0.5 * Math.sin(nx * 14.0 + tSec * 7.8);
          const wave2 = 0.5 + 0.5 * Math.sin(nx * 29.0 - tSec * 11.4);
          const wave3 = 0.5 + 0.5 * Math.sin(nx * 7.5 + tSec * 4.2);
          const tongue = 0.38 + 0.48 * centerCrestArr[x] + 0.22 * wave1 * wave3 + 0.14 * wave2;
          const jitter = 0.80 + rndTable[rndIdx++ & RND_MASK] * 0.28;
          const heat = Math.min(255, (255 * fuel * tongue * jitter * edgeFadeArr[x]) | 0);
          fireBuf[baseRow + x] = heat;
          const h2 = (heat * (0.85 + rndTable[rndIdx++ & RND_MASK] * 0.15)) | 0;
          if (h2 > fireBuf[baseRow2 + x]) fireBuf[baseRow2 + x] = h2;
        }

        const extraCool = tSec > 1.82 ? 2.6 : 0;
        const maxX = FW - 1;
        for (let y = 0; y < FH - 2; y++) {
          const rowOff = y * FW;
          const below1 = (y + 1) * FW;
          const below2 = (y + 2) * FW;
          const heightCool = (1 - y / FH) * 1.45;
          const windPhase = y * 0.15 - tSec * 6.8;
          const rowCurl = Math.sin(windPhase) * 1.1;

          for (let x = 0; x < FW; x++) {
            const drift = (rowCurl + (rndTable[rndIdx++ & RND_MASK] - 0.5) * 1.65) | 0;
            let sx = x + drift;
            if (sx < 0) sx = 0;
            else if (sx > maxX) sx = maxX;
            let sx2 = x + (drift >> 1);
            if (sx2 < 0) sx2 = 0;
            else if (sx2 > maxX) sx2 = maxX;

            const sample = (
              (fireBuf[below1 + sx] << 1) +
              fireBuf[below2 + sx2] +
              fireBuf[below1 + x]
            ) * 0.25;

            const cool = (1.55 + rndTable[rndIdx++ & RND_MASK] * 4.1 + heightCool) * centerBoostArr[x] + extraCool;
            const nextVal = sample - cool;
            fireBuf[rowOff + x] = nextVal > 0 ? nextVal : 0;
          }
        }
        rndIdx = (rndIdx + 137) & RND_MASK;
      };

      const renderFrame = (now) => {
        if (stopped) return;
        if (!startTs) {
          startTs = now;
          lastTs = now;
        }
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        const tSec = (now - startTs) / 1000;

        if (tSec > 3.5) {
          cleanup();
          return;
        }

        simAcc += dt;
        const maxSteps = isMobile ? 1 : 2;
        let steps = 0;
        while (simAcc >= SIM_STEP && steps < maxSteps) {
          stepFire(tSec);
          simAcc -= SIM_STEP;
          steps++;
        }

        // Fast 32-bit LUT pixel fill
        for (let i = 0; i < fireBuf.length; i++) {
          pixels32[i] = palette32[fireBuf[i]];
        }
        offCtx.putImageData(imgData, 0, 0);

        // Single GPU-native source-over composite (zero expensive mobile 'screen' readback!)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, vw, vh);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'low';
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(offCanvas, -vw * 0.04, vh * 0.08, vw * 1.08, vh * 0.96);

        // Spawn continuous sparks while fuel is burning
        if (tSec < 2.05 && sparks.length < maxSparks) {
          const toAdd = tSec < 0.45 ? 2 : 1;
          for (let k = 0; k < toAdd; k++) {
            if (Math.random() < 0.78) spawnSpark(tSec < 0.45);
          }
        }

        // Update & draw crisp motion-streaked glowing sparks
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.life += dt;
          if (s.life >= s.maxLife || s.y < -30) {
            sparks.splice(i, 1);
            continue;
          }
          const prevX = s.x;
          const prevY = s.y;
          const windX = Math.sin(s.phase + tSec * s.freq) * s.sway;
          s.x += (s.vx + windX) * dt;
          s.y += s.vy * dt;
          s.vy *= 0.992;

          const pLife = s.life / s.maxLife;
          const flicker = 0.65 + 0.35 * Math.sin(tSec * 28 + s.phase);
          const alpha = Math.sin(Math.min(1, pLife) * Math.PI) * flicker * (tSec > 2.4 ? Math.max(0, 1 - (tSec - 2.4) / 1.0) : 1);
          if (alpha <= 0.02) continue;

          const tailX = s.x - (s.x - prevX) * 2.5;
          const tailY = s.y - (s.y - prevY) * 2.5;
          ctx.strokeStyle = s.hot > 0.55
            ? `rgba(255, 240, 175, ${alpha})`
            : `rgba(255, 138, 32, ${alpha})`;
          ctx.lineWidth = s.size * (1 - pLife * 0.55);
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
        }

        rafId = requestAnimationFrame(renderFrame);
      };

      // Pre-warm 8 thermal ticks so flames are already curling organically on frame 1
      for (let w = 0; w < 8; w++) stepFire(w * 0.025);
      rafId = requestAnimationFrame(renderFrame);
    }

    const cleanupTimer = setTimeout(cleanup, 3600);

    window.addEventListener('offline', () => {
      clearTimeout(cleanupTimer);
      cleanup();
    }, { once: true });
  }
  };
  requestAnimationFrame(() => requestAnimationFrame(startOpeningIntro));

  trayModal?.addEventListener('click', (e) => {
    if (e.target === trayModal) {
      trayModal.classList.add('hidden');
    }
  });

  const btnOpenAnatomy = document.getElementById('btn-open-anatomy');
  const anatomyModal = document.getElementById('anatomy-modal');
  const closeAnatomyBtn = document.getElementById('close-anatomy-btn');

  btnOpenAnatomy?.addEventListener('click', () => {
    anatomyModal?.classList.remove('hidden');
  });

  closeAnatomyBtn?.addEventListener('click', () => {
    anatomyModal?.classList.add('hidden');
  });

  anatomyModal?.addEventListener('click', (e) => {
    if (e.target === anatomyModal) anatomyModal.classList.add('hidden');
  });

  document.querySelectorAll('.anatomy-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeAnatomyLayer = parseInt(btn.dataset.layer, 10);
      document.querySelectorAll('.anatomy-tab-btn').forEach((b, idx) => {
        b.className = `anatomy-tab-btn p-1.5 rounded-xl border text-center text-xs font-bold transition ${
          idx === activeAnatomyLayer 
            ? 'bg-amber-500/20 border-amber-500 text-amber-300' 
            : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
        }`;
      });
      document.getElementById('anatomy-icon').textContent = BURGER_LAYERS[activeAnatomyLayer].icon;
      document.getElementById('anatomy-title').textContent = BURGER_LAYERS[activeAnatomyLayer].title;
      document.getElementById('anatomy-desc').textContent = BURGER_LAYERS[activeAnatomyLayer].desc;
    });
  });

  document.getElementById('anatomy-add-btn')?.addEventListener('click', () => {
    addItemToTray('b-7');
    anatomyModal?.classList.add('hidden');
    showToast('آتیش برگر به لیست اضافه شد');
  });

  const itemModal = document.getElementById('item-modal');
  itemModal?.addEventListener('click', (e) => {
    if (e.target === itemModal) itemModal.classList.add('hidden');
  });

  document.getElementById('nav-menu-btn')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Interactive Delivery Neighborhood selection
  document.querySelectorAll('.delivery-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectDeliveryNeighborhood(btn.dataset.id);
    });
  });

  document.querySelectorAll('.delivery-pin-group').forEach(pin => {
    pin.addEventListener('click', () => {
      selectDeliveryNeighborhood(pin.dataset.id);
    });
  });

  document.querySelectorAll('#delivery-map-text-labels text').forEach(text => {
    text.addEventListener('click', () => {
      selectDeliveryNeighborhood(text.dataset.id);
    });
  });

  // Keep --header-height synced with actual sticky header height so category bar never overlaps
  const mainHeader = document.querySelector('header');
  const syncHeaderHeight = () => {
    if (!mainHeader) return;
    document.documentElement.style.setProperty('--header-height', `${Math.ceil(mainHeader.getBoundingClientRect().height)}px`);
  };
  syncHeaderHeight();
  if (mainHeader && typeof ResizeObserver !== 'undefined') {
    const headerObserver = new ResizeObserver(syncHeaderHeight);
    headerObserver.observe(mainHeader);
  }
  window.addEventListener('resize', syncHeaderHeight, { passive: true });

  // Ambient Wood-Oven Cinemagraph Video Controller (Auto-pauses offscreen for 60fps mobile scroll!)
  initHeroAmbientVideo();

  // Live 2027 New Year's Countdown & On-Demand Champagne Fireworks
  initHolidayCountdown();

  // Live 3-Card Mystery Pick Promo System
  initSpinWheelSystem();
}

let holidayCountdownTimer = null;

function spawnHolidayAddSparkle(anchorEl) {
  if (!anchorEl) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const rect = anchorEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const colors = ['#fde68a', '#fbbf24', '#ef4444', '#ffffff', '#f59e0b'];
  const frag = document.createDocumentFragment();
  const nodes = [];
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.35;
    const dist = 22 + Math.random() * 18;
    const spark = document.createElement('span');
    spark.className = 'xmas-add-spark';
    spark.style.left = `${cx}px`;
    spark.style.top = `${cy}px`;
    spark.style.background = colors[i % colors.length];
    spark.style.boxShadow = `0 0 8px ${colors[i % colors.length]}`;
    spark.style.setProperty('--sx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
    spark.style.setProperty('--sy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
    frag.appendChild(spark);
    nodes.push(spark);
  }
  document.body.appendChild(frag);
  setTimeout(() => nodes.forEach(n => n.remove()), 600);
}

function launchHolidayFireworks({
  showBanner = false,
  yearLabel = '۲۰۲۷',
  titleText = 'سال نو ۲۰۲۷ مبارک',
  subText = 'HAPPY NEW YEAR · ATISH',
  durationMs = 3000
} = {}) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  document.getElementById('nye-fireworks-stage')?.remove();

  const stage = document.createElement('div');
  stage.id = 'nye-fireworks-stage';
  stage.className = 'nye-fireworks-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML = `
    ${showBanner ? '<div class="nye-fireworks-veil"></div>' : ''}
    <canvas class="nye-fireworks-canvas"></canvas>
    ${showBanner ? `
      <div class="nye-fireworks-center">
        <div class="nye-fireworks-year" dir="ltr">${yearLabel}</div>
        <div class="nye-fireworks-title">${titleText}</div>
        <div class="nye-fireworks-sub" dir="ltr">${subText}</div>
      </div>
    ` : ''}
  `;
  document.body.appendChild(stage);

  const canvas = stage.querySelector('.nye-fireworks-canvas');
  const ctx = canvas?.getContext?.('2d');
  if (!canvas || !ctx) {
    setTimeout(() => stage.remove(), durationMs);
    return;
  }

  const vw = Math.max(320, window.innerWidth);
  const vh = Math.max(480, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  ctx.scale(dpr, dpr);

  const palette = ['#fffbeb', '#fde68a', '#fbbf24', '#f59e0b', '#ef4444', '#fca5a5'];
  const particles = [];
  const spawnBurst = (bx, by, count) => {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const spd = 1.6 + Math.random() * 4.4;
      particles.push({
        x: bx,
        y: by,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.8,
        life: 1,
        decay: 0.012 + Math.random() * 0.014,
        size: 1.6 + Math.random() * 2.4,
        color: palette[Math.floor(Math.random() * palette.length)]
      });
    }
  };

  const bursts = [
    { at: 60, x: vw * 0.26, y: vh * 0.26, n: 34 },
    { at: 320, x: vw * 0.74, y: vh * 0.24, n: 34 },
    { at: 640, x: vw * 0.50, y: vh * 0.20, n: 42 },
    { at: 1080, x: vw * 0.32, y: vh * 0.36, n: 30 },
    { at: 1420, x: vw * 0.68, y: vh * 0.34, n: 30 }
  ];
  const burstTimers = bursts.map(b => setTimeout(() => spawnBurst(b.x, b.y, b.n), b.at));

  let rafId = 0;
  let stopped = false;
  const startTime = performance.now();

  const tick = (now) => {
    if (stopped) return;
    ctx.clearRect(0, 0, vw, vh);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.065;
      p.life -= p.decay;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (now - startTime < durationMs) {
      rafId = requestAnimationFrame(tick);
    }
  };
  rafId = requestAnimationFrame(tick);

  const fadeTimer = setTimeout(() => {
    stage.style.opacity = '0';
  }, Math.max(400, durationMs - 650));

  const endTimer = setTimeout(() => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    burstTimers.forEach(clearTimeout);
    stage.remove();
  }, durationMs);

  window.addEventListener('offline', () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    burstTimers.forEach(clearTimeout);
    clearTimeout(fadeTimer);
    clearTimeout(endTimer);
    stage.remove();
  }, { once: true });
}

function initHolidayCountdown() {
  if (holidayCountdownTimer) {
    clearInterval(holidayCountdownTimer);
    holidayCountdownTimer = null;
  }
  const btn = document.getElementById('xmas-nye-countdown-btn');
  const textEl = document.getElementById('xmas-nye-countdown-text');
  if (!btn || !textEl || !christmasState?.isActive || !christmasState?.isNewYearEve) return;

  const targetYr = christmasState.targetNewYear || 2027;
  // Exact midnight Jan 1 in Asia/Tehran (+03:30)
  const targetMs = Date.parse(`${targetYr}-01-01T00:00:00+03:30`);
  let celebratedMidnight = christmasState.isNewYearStarted;

  btn.addEventListener('click', () => {
    launchHolidayFireworks({
      showBanner: celebratedMidnight,
      yearLabel: toPersianDigits(targetYr),
      titleText: `سال نو ${toPersianDigits(targetYr)} مبارک`,
      subText: 'HAPPY NEW YEAR · ATISH',
      durationMs: 2800
    });
  });

  const pad2 = (n) => toPersianDigits(String(n).padStart(2, '0'));

  const updateTick = () => {
    if (celebratedMidnight) {
      textEl.textContent = `سال نو ${toPersianDigits(targetYr)} مبارک · آتش‌بازی`;
      return;
    }
    const diff = targetMs - Date.now();
    if (diff <= 0) {
      celebratedMidnight = true;
      textEl.textContent = `سال نو ${toPersianDigits(targetYr)} مبارک · آتش‌بازی`;
      launchHolidayFireworks({
        showBanner: true,
        yearLabel: toPersianDigits(targetYr),
        titleText: `سال نو ${toPersianDigits(targetYr)} مبارک`,
        subText: 'HAPPY NEW YEAR · ATISH',
        durationMs: 3600
      });
      if (holidayCountdownTimer) {
        clearInterval(holidayCountdownTimer);
        holidayCountdownTimer = null;
      }
      return;
    }
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const dayPrefix = days > 0 ? `${toPersianDigits(days)} روز و ` : '';
    textEl.textContent = `تا سال ${toPersianDigits(targetYr)} · ${dayPrefix}${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
  };

  updateTick();
  if (!celebratedMidnight) {
    holidayCountdownTimer = setInterval(updateTick, 1000);
  }
}

function initHeroAmbientVideo() {
  const video = document.getElementById('atish-hero-video');
  if (!video) return;

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;

  if (prefersReduced) {
    video.pause();
    return;
  }

  let isHeroVisible = true;
  const safePlay = () => {
    if (!isHeroVisible || document.hidden) return;
    const p = video.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  };

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        isHeroVisible = visible;
        if (visible) safePlay();
        else video.pause();
      },
      { threshold: 0.05 }
    );
    io.observe(video);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause();
    else safePlay();
  });

  safePlay();
}


// =========================================================================
// ATISH SPIN-THE-WHEEL PROMO ENGINE (8 Slices: 5%, 10%, 20%, 30% + 4 Fun)
// =========================================================================
// Server-Side Rules (ArvanCloud Edge Function — ZERO secrets in public repo/frontend):
// - Code Format: 1 BIG uppercase letter (A-Z, excluding I/O) + 8 digits -> e.g. K48-912-607
// - Uncrackable Security: CSPRNG random generation + private server-side vault
// - 1 spin per device
// - Global Depletion Quotas (50 total): 5% = 20, 10% = 15, 20% = 10, 30% = 5
// - Auto-expires automatically 3 days after the user receives the code
const SPIN_API_BASE = 'https://atish-api.hamidrghavami-srvao.arvanedge.ir';
const SPIN_CODE_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days automatic expiry
const SPIN_CODE_PATTERN = /^[A-Z][0-9]{2}-[0-9]{3}-[0-9]{3}$/; // e.g. K48-912-607

// Targeted 2-Dish Iran-Economy Discounts (Cohesive Matte Charcoal + Atish Ember Palette):
// 10% ONLY on پیتزا گوشت و قارچ آمریکایی (ap-4) + 5% ONLY on آتیش برگر (b-7)
const SPIN_TARGET_OFFERS = [
  {
    id: 'offer-meat-10',
    discount: 10,
    itemId: 'ap-4',
    shortLabel: '۱۰٪ گوشت و قارچ',
    product: 'پیتزا گوشت و قارچ آمریکایی',
    image: '/images/test-studio-meat-pizza.webp',
    badgeClass: 'bg-orange-500/20 text-orange-300'
  },
  {
    id: 'offer-burger-5',
    discount: 5,
    itemId: 'b-7',
    shortLabel: '۵٪ آتیش برگر',
    product: 'آتیش برگر',
    image: '/images/studio-atish-burger.webp',
    badgeClass: 'bg-white/[0.09] text-zinc-200'
  }
];

// 3-Card Mystery Pick Outcomes (2 Iran-Economy Target Dishes + 1 Miss — Easy to swap in SPIN_TARGET_OFFERS!)
function getMysteryOutcomes() {
  const meatOffer = SPIN_TARGET_OFFERS[0];
  const burgerOffer = SPIN_TARGET_OFFERS[1];
  return [
    {
      id: 'disc-10-meat',
      cardShortTitle: 'گوشت و قارچ',
      label: `${toPersianDigits(meatOffer.discount)}٪ ${meatOffer.product}`,
      product: meatOffer.product,
      itemId: meatOffer.itemId,
      image: meatOffer.image,
      isWin: true,
      discount: meatOffer.discount,
      tier: 'hot',
      sub: `${toPersianDigits(meatOffer.discount)}٪ تخفیف اختصاصی فقط روی ${meatOffer.product}`
    },
    {
      id: 'disc-5-burger',
      cardShortTitle: 'آتیش برگر',
      label: `${toPersianDigits(burgerOffer.discount)}٪ ${burgerOffer.product}`,
      product: burgerOffer.product,
      itemId: burgerOffer.itemId,
      image: burgerOffer.image,
      isWin: true,
      discount: burgerOffer.discount,
      tier: 'warm',
      sub: `${toPersianDigits(burgerOffer.discount)}٪ تخفیف اختصاصی فقط روی ${burgerOffer.product}`
    },
    {
      id: 'miss',
      cardShortTitle: 'شانس بعدی',
      label: 'شانس بعدی',
      product: '',
      itemId: null,
      image: '',
      isWin: false,
      discount: 0,
      tier: 'miss',
      sub: 'این بار پوچ شد — دفعه بعدی دوباره شانست رو امتحان کن!'
    }
  ];
}

function resolveMysteryOutcome(outcomes, data) {
  const id = String(data?.sliceId || '');
  const pct = Number(data?.percent || 0);
  if (pct === 10 || id.includes('10') || id.includes('meat')) return outcomes[0];
  if (pct === 5 || id.includes('5') || id.includes('burger')) return outcomes[1];
  if (id === 'disc-10-meat') return outcomes[0];
  if (id === 'disc-5-burger') return outcomes[1];
  return outcomes[2];
}

// Note: All secrets & quota enforcement live strictly in ArvanCloud Edge Function — NEVER in frontend/repo!
async function requestSpinFromBackend() {
  const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (isLocalHost) {
    // Weighted demo outcome for localhost preview: 40% 10% Meat Pizza, 40% 5% Atish Burger, 20% Miss
    const r = Math.random();
    if (r < 0.4) {
      return { ok: true, sliceId: 'disc-10-meat', code: 'K48-912-607', percent: 10, issuedAt: Date.now(), expiresAt: Date.now() + SPIN_CODE_TTL_MS };
    }
    if (r < 0.8) {
      return { ok: true, sliceId: 'disc-5-burger', code: 'B25-418-903', percent: 5, issuedAt: Date.now(), expiresAt: Date.now() + SPIN_CODE_TTL_MS };
    }
    return { ok: true, sliceId: 'miss', code: null, percent: 0, issuedAt: Date.now(), expiresAt: Date.now() + SPIN_CODE_TTL_MS };
  }
  const res = await fetch(`${SPIN_API_BASE}/api/spin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.reason === 'disabled' ? 'disabled' : 'Spin API unavailable');
  }
  return data; // { ok, sliceId, code, percent, issuedAt, expiresAt }
}

function initSpinWheelSystem() {
  const openBtn = document.getElementById('btn-open-spin-wheel');
  const modal = document.getElementById('spin-wheel-modal');
  const closeBtn = document.getElementById('close-spin-modal-btn');
  const soundToggleBtn = document.getElementById('spin-sound-toggle-btn');
  const cardsGrid = document.getElementById('mystery-cards-grid');
  const resultBox = document.getElementById('spin-wheel-result');

  if (!modal || !cardsGrid || !resultBox) return;

  const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  // Zero-Asset Web Audio API Sound Engine (100% Safari & iOS Safari Hardware-Clock Safe!)
  let spinAudioCtx = null;
  let spinMasterGain = null;
  let spinSoundMuted = false;

  const SOUND_ON_SVG = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const SOUND_OFF_SVG = `<svg class="w-4 h-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

  const unlockAudioCtx = () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!spinAudioCtx) {
        spinAudioCtx = new AudioCtx();
        spinMasterGain = spinAudioCtx.createGain();
        spinMasterGain.gain.value = spinSoundMuted ? 0 : 1;
        spinMasterGain.connect(spinAudioCtx.destination);
      }
      if (spinAudioCtx.state === 'suspended') {
        spinAudioCtx.resume().catch(() => {});
      }
      // Safari / iOS Safari requires playing a synchronous buffer inside the tap gesture to wake hardware audio
      const silentBuf = spinAudioCtx.createBuffer(1, 1, 22050);
      const silentSrc = spinAudioCtx.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(spinMasterGain);
      silentSrc.start(0);
      return spinAudioCtx;
    } catch {
      return null;
    }
  };

  // Tactile luxury card-flip snap + soft velvet whoosh (zero audio files)
  const playCardFlip = (volume = 0.36) => {
    if (spinSoundMuted) return;
    const ctx = unlockAudioCtx();
    if (!ctx || !spinMasterGain) return;
    try {
      const now = ctx.currentTime + 0.006;

      // Layer 1: Crisp cardstock snap
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.065);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
      osc.connect(gain);
      gain.connect(spinMasterGain);
      osc.start(now);
      osc.stop(now + 0.08);

      // Layer 2: Short airy paper swish via filtered noise buffer
      const bufLen = Math.floor(ctx.sampleRate * 0.09);
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.Q.setValueAtTime(1.4, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(volume * 0.55, now + 0.015);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
      noiseSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(spinMasterGain);
      noiseSrc.start(now);
      noiseSrc.stop(now + 0.095);
    } catch {}
  };

  // Warm ascending luxury bell chime on win
  const playWinChime = (delaySec = 0.02) => {
    if (spinSoundMuted) return;
    const ctx = unlockAudioCtx();
    if (!ctx || !spinMasterGain) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      notes.forEach((freq, idx) => {
        const start = ctx.currentTime + delaySec + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.32, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.50);

        osc.connect(gain);
        gain.connect(spinMasterGain);
        osc.start(start);
        osc.stop(start + 0.54);
      });
    } catch {}
  };

  // Subtle soft muted tone on non-win
  const playMissTone = (delaySec = 0.02) => {
    if (spinSoundMuted) return;
    const ctx = unlockAudioCtx();
    if (!ctx || !spinMasterGain) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.24);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

      osc.connect(gain);
      gain.connect(spinMasterGain);
      osc.start(now);
      osc.stop(now + 0.30);
    } catch {}
  };

  soundToggleBtn?.addEventListener('click', () => {
    spinSoundMuted = !spinSoundMuted;
    soundToggleBtn.innerHTML = spinSoundMuted ? SOUND_OFF_SVG : SOUND_ON_SVG;
    if (spinMasterGain && spinAudioCtx) {
      spinMasterGain.gain.setValueAtTime(spinSoundMuted ? 0 : 1, spinAudioCtx.currentTime);
    }
    if (!spinSoundMuted) playCardFlip(0.28);
  });

  let isPicking = false;
  let hasPickedThisOpen = false;

  const getSavedSpin = () => {
    if (isLocalHost) return null; // Allow unlimited test picks on localhost
    try {
      const raw = localStorage.getItem('atish_spin_result');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const buildCardBackHtml = (outcome, isPicked) => {
    if (outcome.isWin) {
      const isHot = outcome.tier === 'hot';
      return `
        <div class="mystery-card-back-inner ${isHot ? 'is-hot' : 'is-warm'}">
          ${isPicked ? `<span class="mystery-picked-tag">شانس شما</span>` : ''}
          <img src="${outcome.image}" alt="${outcome.product}" class="w-16 h-12 sm:w-20 sm:h-14 object-contain flex-shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]" />
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black leading-none ${isHot ? 'bg-gradient-to-l from-[#f97316] to-[#ea580c] text-white' : 'bg-orange-500/20 text-orange-200 border border-orange-400/30'}">${toPersianDigits(outcome.discount)}٪ تخفیف</span>
          <span class="text-[10.5px] font-extrabold text-zinc-100 leading-tight text-center line-clamp-1">${outcome.cardShortTitle}</span>
        </div>
      `;
    }
    return `
      <div class="mystery-card-back-inner is-miss">
        ${isPicked ? `<span class="mystery-picked-tag is-miss-tag">انتخاب شما</span>` : ''}
        <span class="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-zinc-500">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </span>
        <span class="text-[11px] font-black text-zinc-400 leading-tight text-center">شانس بعدی</span>
      </div>
    `;
  };

  const renderMysteryCards = (revealedState = null) => {
    const labels = ['کارت ۱', 'کارت ۲', 'کارت ۳'];
    cardsGrid.innerHTML = [0, 1, 2].map((idx) => {
      const isRevealed = Boolean(revealedState);
      const isPicked = revealedState?.pickedIdx === idx;
      const isDimmed = isRevealed && !isPicked;
      const outcome = revealedState?.cardOutcomes?.[idx] || null;
      return `
        <button
          type="button"
          data-card-idx="${idx}"
          class="mystery-card ${isRevealed ? 'is-flipped' : ''} ${isPicked ? 'is-picked' : ''} ${isDimmed ? 'is-dimmed' : ''}"
          aria-label="انتخاب ${labels[idx]}"
          ${isRevealed ? 'disabled' : ''}
        >
          <div class="mystery-card-inner">
            <div class="mystery-card-face mystery-card-front">
              <div class="mystery-card-frame">
                <span class="mystery-card-emblem" aria-hidden="true">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2.5c1.8 3.2 4.8 5.2 4.8 9.2a4.8 4.8 0 0 1-9.6 0c0-1.6.5-3 1.4-4.2.2 1.2 1 2 2 2.3-.5-2.6.2-5 1.4-7.3Z"/>
                  </svg>
                </span>
                <span class="text-[11px] font-extrabold text-zinc-300 tracking-tight">${labels[idx]}</span>
              </div>
            </div>
            <div class="mystery-card-face mystery-card-back" data-card-back="${idx}">
              ${outcome ? buildCardBackHtml(outcome, isPicked) : ''}
            </div>
          </div>
        </button>
      `;
    }).join('');

    if (!revealedState) {
      cardsGrid.querySelectorAll('.mystery-card').forEach((cardEl) => {
        cardEl.addEventListener('click', () => {
          const idx = Number(cardEl.getAttribute('data-card-idx'));
          pickMysteryCard(idx);
        });
      });
    }
  };

  const renderIdleState = () => {
    hasPickedThisOpen = false;
    renderMysteryCards(null);
    resultBox.innerHTML = `
      <div class="space-y-3">
        <!-- 2-Dish Floating Cutout Prize Showcase (10% American Meat Pizza + 5% Atish Burger) -->
        <div class="grid grid-cols-2 gap-2.5 text-right">
          ${SPIN_TARGET_OFFERS.map(offer => {
            const dish = menuData.items?.find(i => i.id === offer.itemId);
            const origPrice = dish?.price ? Number(dish.price) : 0;
            const discPrice = origPrice ? Math.round(origPrice * (1 - offer.discount / 100)) : 0;
            return `
              <div class="rounded-[20px] bg-[#101014] p-3 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-1.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${offer.badgeClass}">${toPersianDigits(offer.discount)}٪ تخفیف</span>
                  <img src="${offer.image}" alt="${offer.product}" class="w-12 h-9 object-contain flex-shrink-0" />
                </div>
                <div>
                  <div class="text-[11.5px] font-black text-white leading-snug">${offer.product}</div>
                  ${origPrice ? `
                    <div class="flex items-center gap-1.5 mt-1 text-[10px]">
                      <span class="font-bold text-orange-300">${formatPrice(discPrice)}</span>
                      <span class="text-zinc-500 line-through">${toPersianDigits(origPrice.toLocaleString('en-US'))}</span>
                    </div>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <p class="text-center text-[11.5px] text-zinc-400 font-semibold py-0.5">
          روی یکی از ۳ کارت بالا ضربه بزنید تا جایزه شما باز شود
        </p>
      </div>
    `;
  };

  const renderResultState = (outcome, code, expiresAt) => {
    const restaurantPhone = menuData?.restaurant?.phone || CONFIG.phoneNumber || '02122561949';
    const isExpired = expiresAt && Date.now() > expiresAt;
    const targetItem = outcome.itemId ? menuData.items?.find(i => i.id === outcome.itemId) : null;
    const localRetryBtn = isLocalHost
      ? `<button id="mystery-local-retry-btn" type="button" class="w-full py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 font-bold text-[11px] transition cursor-pointer">انتخاب دوباره (تست لوکال)</button>`
      : '';

    if (outcome.isWin) {
      resultBox.innerHTML = `
        <div class="p-4 rounded-[24px] bg-[#101014] text-center space-y-3">
          <div class="flex items-center justify-center gap-2.5">
            ${outcome.image ? `<img src="${outcome.image}" alt="${outcome.product}" class="w-12 h-9 object-contain" />` : ''}
            <div class="text-right">
              <div class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-300 text-[10.5px] font-black">
                ${isExpired ? 'کد منقضی شده' : `${toPersianDigits(outcome.discount)}٪ تخفیف`}
              </div>
              <div class="text-xs sm:text-sm font-black text-white mt-0.5">${outcome.product || 'غذای منتخب'}</div>
            </div>
          </div>

          ${!isExpired ? `
            <div class="p-2 pr-4 rounded-full bg-[#1b1b22] flex items-center justify-between gap-2 max-w-xs mx-auto">
              <span dir="ltr" class="font-mono font-black text-base text-orange-300 tracking-wider select-all">${escapeHtml(code || '')}</span>
              <button id="copy-spin-code-btn" type="button" class="px-4 py-1.5 rounded-full bg-[#2a2a34] hover:bg-[#363642] text-white font-black text-xs active:scale-95 transition cursor-pointer">
                کپی کد
              </button>
            </div>

            <p class="text-[11px] text-zinc-500 font-medium">
              مهلت استفاده: ۳ روز · مخصوص ${outcome.product} (تلفنی و حضوری)
            </p>

            <div class="grid grid-cols-2 gap-2">
              <a href="tel:${restaurantPhone}" class="py-2.5 px-3 rounded-full bg-[#22222a] hover:bg-[#2d2d37] active:scale-[0.98] text-white font-bold text-xs transition flex items-center justify-center gap-1.5 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-emerald-400">
                ${ICONS.phone}
                <span>تماس و سفارش</span>
              </a>
              ${targetItem ? `
                <button id="spin-jump-item-btn" type="button" class="py-2.5 px-3 rounded-full bg-gradient-to-l from-[#f97316] to-[#ea580c] hover:brightness-110 active:scale-[0.98] text-white font-black text-xs transition cursor-pointer">
                  مشاهده غذا
                </button>
              ` : ''}
            </div>
          ` : ''}
          ${localRetryBtn}
        </div>
      `;

      document.getElementById('spin-jump-item-btn')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        if (targetItem) openItemModal(targetItem);
      });

      document.getElementById('copy-spin-code-btn')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(`کد تخفیف ${toPersianDigits(outcome.discount)}٪ آتیش: ${code}`).then(() => {
          showToast('کد تخفیف کپی شد ✓');
        }).catch(() => {
          showToast(`کد: ${code}`);
        });
      });
    } else {
      resultBox.innerHTML = `
        <div class="p-4 rounded-[24px] bg-[#101014] text-center space-y-3">
          <div class="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.07] text-zinc-300 text-xs font-black">
            شانس بعدی
          </div>
          <p class="text-xs text-zinc-400 leading-relaxed">${outcome.sub}</p>
          ${localRetryBtn}
        </div>
      `;
    }

    document.getElementById('mystery-local-retry-btn')?.addEventListener('click', () => {
      playCardFlip(0.24);
      renderIdleState();
    });
  };

  async function pickMysteryCard(pickedIdx) {
    if (isPicking || hasPickedThisOpen) return;

    const outcomes = getMysteryOutcomes();
    const existing = getSavedSpin();
    if (existing) {
      const savedOutcome = resolveMysteryOutcome(outcomes, existing);
      const others = outcomes.filter(o => o.id !== savedOutcome.id);
      const cardOutcomes = [null, null, null];
      cardOutcomes[pickedIdx] = savedOutcome;
      let oIdx = 0;
      for (let i = 0; i < 3; i++) {
        if (i !== pickedIdx) cardOutcomes[i] = others[oIdx++];
      }
      renderMysteryCards({ pickedIdx, cardOutcomes });
      renderResultState(savedOutcome, existing.code, existing.expiresAt);
      return;
    }

    isPicking = true;
    // Unlock Web Audio synchronously inside user tap gesture BEFORE any await (critical for Safari/iOS!)
    unlockAudioCtx();
    playCardFlip(0.42);

    const allCards = Array.from(cardsGrid.querySelectorAll('.mystery-card'));
    allCards.forEach(c => { c.disabled = true; });

    try {
      const data = await requestSpinFromBackend();
      const chosenOutcome = resolveMysteryOutcome(outcomes, data);

      // Assign chosen outcome to picked card & shuffle the other 2 outcomes onto remaining cards
      const remainingOutcomes = outcomes.filter(o => o.id !== chosenOutcome.id);
      if (Math.random() > 0.5) remainingOutcomes.reverse();

      const cardOutcomes = [null, null, null];
      cardOutcomes[pickedIdx] = chosenOutcome;
      let rPtr = 0;
      for (let i = 0; i < 3; i++) {
        if (i !== pickedIdx) cardOutcomes[i] = remainingOutcomes[rPtr++];
      }

      // Populate backs before flipping
      allCards.forEach((cardEl, i) => {
        const backEl = cardEl.querySelector(`[data-card-back="${i}"]`);
        if (backEl) backEl.innerHTML = buildCardBackHtml(cardOutcomes[i], i === pickedIdx);
      });

      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pickedCardEl = allCards[pickedIdx];
      if (pickedCardEl) {
        pickedCardEl.classList.add('is-flipped', 'is-picked');
      }

      const finishReveal = () => {
        hasPickedThisOpen = true;
        isPicking = false;
        if (chosenOutcome.isWin) playWinChime(0.02);
        else playMissTone(0.02);

        const expiresAt = data.expiresAt || (Date.now() + SPIN_CODE_TTL_MS);
        try {
          localStorage.setItem('atish_spin_result', JSON.stringify({
            sliceId: chosenOutcome.id,
            percent: chosenOutcome.discount,
            pickedIdx,
            code: data.code || null,
            issuedAt: data.issuedAt || Date.now(),
            expiresAt
          }));
        } catch {}

        renderResultState(chosenOutcome, data.code || null, expiresAt);

        // Softly reveal the other 2 unselected cards shortly after so user sees what was hidden
        setTimeout(() => {
          allCards.forEach((cardEl, i) => {
            if (i !== pickedIdx) {
              cardEl.classList.add('is-flipped', 'is-dimmed');
            }
          });
          playCardFlip(0.16);
        }, prefersReduced ? 0 : 480);
      };

      if (prefersReduced) {
        finishReveal();
      } else {
        setTimeout(finishReveal, 420);
      }
    } catch {
      isPicking = false;
      showToast('خطا در اتصال به سرور کارت شانس');
      renderIdleState();
    }
  }

  const openModal = () => {
    unlockAudioCtx();
    const outcomes = getMysteryOutcomes();
    const saved = getSavedSpin();
    if (saved) {
      const savedOutcome = resolveMysteryOutcome(outcomes, saved);
      const savedIdx = typeof saved.pickedIdx === 'number' ? saved.pickedIdx : 1;
      const others = outcomes.filter(o => o.id !== savedOutcome.id);
      const cardOutcomes = [null, null, null];
      cardOutcomes[savedIdx] = savedOutcome;
      let oPtr = 0;
      for (let i = 0; i < 3; i++) {
        if (i !== savedIdx) cardOutcomes[i] = others[oPtr++];
      }
      hasPickedThisOpen = true;
      renderMysteryCards({ pickedIdx: savedIdx, cardOutcomes });
      renderResultState(savedOutcome, saved.code, saved.expiresAt);
    } else {
      renderIdleState();
    }
    modal.classList.remove('hidden');
  };

  openBtn?.addEventListener('click', openModal);
  closeBtn?.addEventListener('click', () => { if (!isPicking) modal.classList.add('hidden'); });
  modal.addEventListener('click', (e) => {
    if (e.target === modal && !isPicking) modal.classList.add('hidden');
  });

  // Keep zero idle Edge Compute / S3 reads while disabled in production.
  // Show locally on localhost/127.0.0.1 so you can preview & test in Safari.
  const SPIN_WHEEL_POLLING_ENABLED = false;
  if (isLocalHost) {
    openBtn?.classList.remove('hidden');
  } else if (SPIN_WHEEL_POLLING_ENABLED) {
    fetch(`${SPIN_API_BASE}/api/wheel-status`)
      .then(r => r.json())
      .then(status => {
        if (status && status.wheelEnabled === true) {
          openBtn?.classList.remove('hidden');
        } else {
          openBtn?.classList.add('hidden');
        }
      })
      .catch(() => {
        openBtn?.classList.add('hidden');
      });
  } else {
    openBtn?.classList.add('hidden');
  }
}

let itemSelectedShape = {}; // itemId -> shapeId ('normal' | 'heart')

function getItemTrayCount(item) {
  if (!item) return 0;
  let count = orderTray[item.id] || 0;
  if (item.shapes) {
    item.shapes.forEach(s => {
      count += (orderTray[`${item.id}:${s.id}`] || 0);
    });
  }
  return count;
}

function getTrayItemDetails(key) {
  if (!key) return null;
  if (key.includes(':')) {
    const [id, shapeId] = key.split(':');
    const baseItem = menuData.items.find(i => i.id === id);
    if (!baseItem) return null;
    const shape = baseItem.shapes?.find(s => s.id === shapeId) || baseItem.shapes?.[0];
    return {
      key,
      id: baseItem.id,
      title: `${baseItem.title} (${shape?.name || 'کلاسیک'})`,
      image: shape?.image || baseItem.image,
      ingredients: shape?.id === 'heart' ? 'خمیر پیتزا طرح قلبی، ' + (baseItem.ingredients || '') : baseItem.ingredients,
      placeholderIcon: '🍕',
      price: shape?.price || baseItem.price
    };
  }
  const item = menuData.items.find(i => i.id === key);
  if (!item) return null;
  return {
    key,
    id: item.id,
    title: item.title,
    image: item.image,
    ingredients: item.ingredients,
    placeholderIcon: item.placeholderIcon,
    price: item.price
  };
}

function updateTrayModalInPlace(itemId) {
  const trayModal = document.getElementById('tray-modal');
  if (!trayModal || trayModal.classList.contains('hidden')) return false;

  const qtyEl = document.getElementById(`tray-item-qty-${itemId}`);
  if (!qtyEl) return false;

  const item = getTrayItemDetails(itemId);
  if (!item) return false;

  const qty = orderTray[itemId] || 0;
  const itemPrice = item.price ? Number(item.price) : 0;
  const totalCount = getTrayTotalCount();
  const totalPrice = getTrayTotalPrice();

  // 1. Update quantity
  qtyEl.textContent = toPersianDigits(qty);

  // 2. Update subtotal
  const subtotalEl = document.getElementById(`tray-item-subtotal-${itemId}`);
  if (subtotalEl) {
    if (itemPrice > 0) {
      subtotalEl.innerHTML = `
        <span class="text-xs font-black text-amber-400 whitespace-nowrap">${formatPrice(itemPrice * qty)}</span>
        ${qty > 1 ? `<span class="text-[10px] text-zinc-400 font-medium whitespace-nowrap tabular-nums">(${toPersianDigits(qty)} × ${toPersianDigits(itemPrice.toLocaleString('en-US'))})</span>` : ''}
      `;
    } else {
      subtotalEl.innerHTML = `<span class="text-[10px] text-zinc-400 font-light truncate max-w-[140px] block">${item.ingredients || 'آتیش'}</span>`;
    }
  }

  // 3. Update receipt meta count
  const headerTotals = document.getElementById('tray-header-totals');
  if (headerTotals) {
    headerTotals.textContent = `${toPersianDigits(totalCount)} قلم · تومان`;
  }

  // 4. Update bottom tear-off total stub
  const totalCountEl = document.getElementById('tray-total-card-count');
  if (totalCountEl) {
    totalCountEl.textContent = `${toPersianDigits(totalCount)} قلم غذا`;
  }
  const totalPriceEl = document.getElementById('tray-total-card-price');
  if (totalPriceEl) {
    totalPriceEl.textContent = totalPrice > 0 ? formatPrice(totalPrice) : '-';
  }

  return true;
}

function isItemUnavailable(item, shape = null) {
  if (!item) return false;
  if (item.isHidden === true || item.isAvailable === false) return true;
  if (shape && shape.isAvailable === false) return true;
  return false;
}

function addItemToTray(itemId, qty = 1) {
  const [baseId, shapeId] = String(itemId).split(':');
  const menuItem = menuData?.items?.find(i => i.id === baseId);
  const shapeObj = shapeId && menuItem?.shapes ? menuItem.shapes.find(s => s.id === shapeId) : null;
  if (isItemUnavailable(menuItem, shapeObj)) return;
  const delta = Math.max(1, Number(qty) || 1);
  orderTray[itemId] = (orderTray[itemId] || 0) + delta;
  saveTray(itemId);
  const trayModal = document.getElementById('tray-modal');
  if (trayModal && !trayModal.classList.contains('hidden')) {
    if (!updateTrayModalInPlace(itemId)) {
      renderTrayModal();
    }
  }
}

function removeItemFromTray(itemId) {
  if (!orderTray[itemId]) return;
  orderTray[itemId] -= 1;
  const remaining = orderTray[itemId];
  const trayModal = document.getElementById('tray-modal');
  const isTrayOpen = trayModal && !trayModal.classList.contains('hidden');
  if (remaining <= 0) {
    delete orderTray[itemId];
    saveTray(itemId);
    if (isTrayOpen) renderTrayModal();
    return;
  }
  saveTray(itemId);
  if (isTrayOpen && !updateTrayModalInPlace(itemId)) {
    renderTrayModal();
  }
}

function deleteItemFromTray(itemId) {
  delete orderTray[itemId];
  saveTray(itemId);
  const trayModal = document.getElementById('tray-modal');
  if (trayModal && !trayModal.classList.contains('hidden')) {
    renderTrayModal();
  }
}

function clearTray() {
  orderTray = {};
  saveTray();
  const trayModal = document.getElementById('tray-modal');
  if (trayModal && !trayModal.classList.contains('hidden')) {
    renderTrayModal();
  }
}

function getOrderSummaryText() {
  const itemIds = Object.keys(orderTray);
  let orderSummaryText = `سفارش من از پیتزا آتیش:\n`;
  let orderTotalSum = 0;
  itemIds.forEach((id, idx) => {
    const item = getTrayItemDetails(id);
    if (item) {
      const qty = orderTray[id];
      const itemPrice = item.price ? Number(item.price) : 0;
      const subtotal = itemPrice * qty;
      orderTotalSum += subtotal;
      const priceText = itemPrice > 0 ? ` — ${formatPrice(subtotal)}` : '';
      orderSummaryText += `${toPersianDigits(idx + 1)}. ${item.title} × ${toPersianDigits(qty)}${priceText}\n`;
    }
  });
  if (orderTotalSum > 0) {
    orderSummaryText += `\nجمع کل: ${formatPrice(orderTotalSum)}\n`;
  }
  orderSummaryText += `تلفن سفارش: ۰۲۱-۲۲۵۶۱۹۴۹`;
  return orderSummaryText;
}

function getSmartTrayUpsells(itemIds) {
  const mainCats = new Set(['american-pizzas', 'family-pizzas', 'italian-pizzas', 'burgers', 'sandwiches', 'fried']);
  let hasMain = false;
  let hasDrink = false;
  let hasSide = false;
  for (const key of itemIds) {
    const baseId = key.split(':')[0];
    const it = menuData.items?.find(i => i.id === baseId);
    if (!it) continue;
    if (mainCats.has(it.categoryId)) hasMain = true;
    if (it.categoryId === 'drinks') hasDrink = true;
    if (it.categoryId === 'sides') hasSide = true;
  }
  if (!hasMain || (hasDrink && hasSide)) return [];

  const picks = [];
  if (!hasDrink) {
    const coke = menuData.items?.find(i => i.id === 'dr-2' && !isItemUnavailable(i));
    if (coke) {
      picks.push({
        trayKey: 'dr-2:coke',
        title: 'نوشابه کوکا',
        price: coke.price,
        image: getCutoutSrc(coke.image) || getImgSrc(coke.image)
      });
    }
  }
  if (!hasSide) {
    const fries = menuData.items?.find(i => i.id === 'sd-1' && !isItemUnavailable(i));
    if (fries) {
      picks.push({
        trayKey: 'sd-1',
        title: 'سیب‌زمینی ساده',
        price: fries.price,
        image: getCutoutSrc(fries.image) || getImgSrc(fries.image)
      });
    }
  }
  return picks.slice(0, 2);
}

function renderTrayModal() {
  const box = document.getElementById('tray-modal-box');
  const restaurant = menuData?.restaurant || CONFIG;
  if (!box) return;

  const itemIds = Object.keys(orderTray);
  const totalCount = getTrayTotalCount();

  let ticketTimeStr = '';
  let ticketDateStr = '';
  try {
    const now = new Date();
    ticketTimeStr = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
    ticketDateStr = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  } catch {
    ticketTimeStr = '';
    ticketDateStr = 'منوی رسمی آتیش';
  }

  if (itemIds.length === 0) {
    box.innerHTML = `
      <div class="atish-ticket-card">
        <div class="atish-ticket-top px-5 pt-4 pb-5">
          <div class="flex items-center justify-between mb-3">
            <button
              type="button"
              id="close-empty-tray-x"
              aria-label="بستن"
              class="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-90 flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer"
            >
              ${ICONS.close}
            </button>
            <span class="px-3.5 py-1 rounded-full bg-[#121216] ring-1 ring-white/10 text-zinc-200 text-[11px] font-bold tracking-tight">پیش‌فاکتور خالی</span>
            <span class="w-8"></span>
          </div>
          <div class="text-center">
            <div class="text-2xl font-black text-white tracking-tight">پیتزا آتیش</div>
            <div class="text-[11px] text-zinc-400 mt-0.5">${ticketDateStr}${ticketTimeStr ? ` · ${ticketTimeStr}` : ''}</div>
          </div>
        </div>
        <div class="atish-ticket-seam"><div class="atish-ticket-perf"></div></div>
        <div class="atish-ticket-bottom px-6 pt-4 pb-6 text-center">
          <div class="w-12 h-12 mx-auto rounded-full bg-white/[0.06] flex items-center justify-center text-xl mb-2.5">🧾</div>
          <h3 class="text-sm font-black text-white mb-1">لیست سفارش شما خالی است</h3>
          <p class="text-xs text-zinc-400 mb-4">غذاهای مورد علاقه خود را با زدن دکمه (+) اضافه کنید.</p>
          <button
            type="button"
            id="close-empty-tray-btn"
            class="w-full py-3 rounded-full bg-[#26262e] hover:bg-[#32323c] active:scale-[0.98] text-white font-bold text-xs transition cursor-pointer"
          >
            مشاهده منو و افزودن غذا
          </button>
        </div>
      </div>
    `;
    const closeEmpty = () => document.getElementById('tray-modal')?.classList.add('hidden');
    document.getElementById('close-empty-tray-btn')?.addEventListener('click', closeEmpty);
    document.getElementById('close-empty-tray-x')?.addEventListener('click', closeEmpty);
    return;
  }

  const totalPrice = getTrayTotalPrice();
  const upsells = getSmartTrayUpsells(itemIds);

  box.innerHTML = `
    <div class="atish-ticket-card">
      <!-- UPPER BILL BODY: Header + Dishes + Upsells (Reads Like a Boutique Restaurant Check) -->
      <div class="atish-ticket-top px-5 pt-4 pb-3 flex flex-col">
        <!-- Minimal 3-Slot Check Header -->
        <div class="flex items-center justify-between gap-2 mb-3.5">
          <button
            type="button"
            id="close-tray-btn"
            aria-label="بستن"
            class="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.15] active:scale-90 flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer"
          >
            ${ICONS.close}
          </button>

          <div class="text-center">
            <h2 class="text-[15px] font-black text-white tracking-tight leading-snug">پیش‌فاکتور پیتزا آتیش</h2>
            <span class="text-[10.5px] text-zinc-400 font-medium block mt-0.5">${ticketDateStr}${ticketTimeStr ? ` · ${ticketTimeStr}` : ''}</span>
          </div>

          <button
            type="button"
            id="btn-clear-tray"
            aria-label="خالی کردن لیست"
            title="خالی کردن لیست"
            class="w-8 h-8 rounded-full bg-red-500/12 hover:bg-red-500/24 active:scale-90 flex items-center justify-center text-red-400 hover:text-red-300 transition cursor-pointer [&_svg]:w-4 [&_svg]:h-4"
          >
            ${ICONS.trash}
          </button>
        </div>

        <!-- Subtle Receipt Table Meta Row -->
        <div class="flex items-center justify-between text-[10.5px] font-semibold text-zinc-500 pb-2 border-b border-white/[0.08]">
          <span>شرح سفارش</span>
          <span id="tray-header-totals">${toPersianDigits(totalCount)} قلم · تومان</span>
        </div>

        <!-- Scrollable Restaurant Check Line Items -->
        <div class="atish-ticket-scroll flex flex-col divide-y divide-white/[0.07] max-h-[38vh] overflow-y-auto pr-0.5">
          ${itemIds.map(id => {
            const item = getTrayItemDetails(id);
            if (!item) return '';
            const qty = orderTray[id];
            const cutout = getCutoutSrc(item.image);
            const imgSrc = cutout || getThumbSrc(item.image);
            const itemPrice = item.price ? Number(item.price) : 0;
            return `
              <div class="flex items-center justify-between gap-2.5 py-2.5">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-12 h-10 flex-shrink-0 flex items-center justify-center rounded-xl bg-white/[0.04] p-1">
                    <img src="${imgSrc}" alt="${item.title}" class="${cutout ? 'w-full h-full object-contain studio-card-img' : 'w-full h-full object-cover rounded-lg'}" onerror="this.src='/images/logo.webp'" />
                  </div>
                  <div class="text-right min-w-0">
                    <h4 class="text-[12.5px] font-black text-white truncate leading-snug">${item.title}</h4>
                    <div id="tray-item-subtotal-${id}" class="flex items-center flex-wrap gap-1.5 mt-0.5">
                      ${itemPrice > 0 ? `
                        <span class="text-xs font-black text-amber-400 whitespace-nowrap">
                          ${formatPrice(itemPrice * qty)}
                        </span>
                        ${qty > 1 ? `<span class="text-[10px] text-zinc-400 font-medium whitespace-nowrap tabular-nums">(${toPersianDigits(qty)} × ${toPersianDigits(itemPrice.toLocaleString('en-US'))})</span>` : ''}
                      ` : `
                        <span class="text-[10px] text-zinc-400 font-light truncate max-w-[140px] block">${item.ingredients || 'آتیش'}</span>
                      `}
                    </div>
                  </div>
                </div>

                <!-- Matte Layered Stepper Capsule -->
                <div class="inline-flex items-center bg-[#26262e] rounded-full p-0.5 gap-1 flex-shrink-0">
                  <button
                    type="button"
                    data-action="increase"
                    data-id="${id}"
                    class="w-7 h-7 rounded-full bg-white/[0.09] hover:bg-white/[0.18] active:scale-90 flex items-center justify-center text-white transition cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5"
                    aria-label="افزایش تعداد"
                  >
                    <span class="pointer-events-none">${ICONS.plus}</span>
                  </button>
                  <span id="tray-item-qty-${id}" class="text-xs font-black text-white min-w-[16px] text-center select-none pointer-events-none tabular-nums">
                    ${toPersianDigits(qty)}
                  </span>
                  <button
                    type="button"
                    data-action="decrease"
                    data-id="${id}"
                    class="w-7 h-7 rounded-full bg-white/[0.09] hover:bg-white/[0.18] active:scale-90 flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5"
                    aria-label="کاهش تعداد"
                  >
                    <span class="pointer-events-none">${ICONS.minus}</span>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${upsells.length > 0 ? `
          <!-- Smart 1-Tap Drink / Side Upsell -->
          <div class="pt-3 mt-1 border-t border-white/[0.07]">
            <div class="text-[10.5px] text-zinc-400 font-semibold mb-1.5">کنار سفارشتون اضافه کنید:</div>
            <div class="grid ${upsells.length === 2 ? 'grid-cols-2' : 'grid-cols-1'} gap-2">
              ${upsells.map(u => `
                <button
                  type="button"
                  data-upsell-key="${u.trayKey}"
                  class="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.045] hover:bg-white/[0.09] active:scale-[0.98] transition cursor-pointer text-right"
                >
                  <div class="flex items-center gap-1.5 min-w-0">
                    <img src="${u.image}" alt="${u.title}" class="w-7 h-6 object-contain flex-shrink-0" />
                    <div class="min-w-0">
                      <div class="text-[10.5px] font-bold text-zinc-100 truncate">${u.title}</div>
                      <div class="text-[9.5px] font-bold text-amber-400">${formatPrice(u.price)}</div>
                    </div>
                  </div>
                  <span class="w-6 h-6 rounded-full bg-gradient-to-l from-[#f97316] to-[#ea580c] text-white flex items-center justify-center flex-shrink-0 [&_svg]:w-3.5 [&_svg]:h-3.5">
                    ${ICONS.plus}
                  </span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>

      <!-- PERFORATED TEAR-OFF NOTCH SEAM (Right Between Dishes & Grand Total!) -->
      <div class="atish-ticket-seam" aria-hidden="true">
        <div class="atish-ticket-perf"></div>
      </div>

      <!-- BOTTOM TEAR-OFF TOTAL STUB: Count + Grand Total + Clean Actions -->
      <div id="tray-total-card" class="atish-ticket-bottom px-5 pt-2 pb-5 flex flex-col">
        <div class="flex items-center justify-between text-xs text-zinc-400 mb-2">
          <span>تعداد اقلام</span>
          <span id="tray-total-card-count" class="text-zinc-200 font-semibold">${toPersianDigits(totalCount)} قلم غذا</span>
        </div>

        <div class="flex items-center justify-between mb-4">
          <span class="text-sm font-black text-white">جمع کل</span>
          <span id="tray-total-card-price" class="text-xl sm:text-[22px] font-black text-amber-400 tracking-tight tabular-nums">${totalPrice > 0 ? formatPrice(totalPrice) : '-'}</span>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <a
            href="tel:${restaurant.phone}"
            class="py-2.5 px-3.5 rounded-full bg-[#24242c] hover:bg-[#30303a] text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap [&_svg]:text-emerald-400"
          >
            ${ICONS.phone}
            <span>تماس و سفارش</span>
          </a>

          <a
            href="${restaurant.snappfoodUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="py-2.5 px-3.5 rounded-full bg-[#24242c] hover:bg-[#30303a] text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap [&_svg]:text-pink-400"
          >
            ${ICONS.scooter}
            <span>اسنپ‌فود</span>
          </a>
        </div>

        <button
          type="button"
          id="btn-copy-order"
          class="mt-2.5 w-full py-2.5 px-4 rounded-full bg-white/[0.05] hover:bg-white/[0.10] text-zinc-200 hover:text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5 [&_svg]:text-amber-400"
        >
          ${ICONS.copy}
          <span>کپی لیست سفارش (برای تماس یا پیامک)</span>
        </button>
      </div>
    </div>
  `;

  document.getElementById('close-tray-btn')?.addEventListener('click', () => {
    document.getElementById('tray-modal')?.classList.add('hidden');
  });

  box.querySelectorAll('button[data-upsell-key]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.dataset.upsellKey;
      if (key) {
        addItemToTray(key);
        showToast('به پیش‌فاکتور اضافه شد ✓');
      }
    });
  });

  box.querySelectorAll('button[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'increase') addItemToTray(id);
      if (action === 'decrease') removeItemFromTray(id);
      if (action === 'delete') deleteItemFromTray(id);
    });
  });

  document.getElementById('btn-copy-order')?.addEventListener('click', () => {
    const text = getOrderSummaryText();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast('لیست سفارش کپی شد ✓');
      }).catch(() => {
        showToast('لیست سفارش آماده خواندن است');
      });
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('لیست سفارش کپی شد ✓');
      } catch {
        showToast('لیست سفارش آماده خواندن است');
      }
    }
  });

  document.getElementById('btn-clear-tray')?.addEventListener('click', () => {
    clearTray();
  });
}

function getImgSrc(img) {
  if (!img) return '';
  if (img.startsWith('./')) return img.slice(1);
  if (img.startsWith('/')) return img;
  return '/' + img;
}

function getThumbSrc(img) {
  const cutout = getCutoutSrc(img);
  if (cutout) return cutout;
  return getImgSrc(img);
}

const BADGE_STAR_SVG = `<svg class="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2l2.92 6.08 6.68.92-4.86 4.66 1.18 6.64L12 17.32 6.08 20.5l1.18-6.64L2.4 9.2l6.68-.92L12 2.2z"/></svg>`;
const BADGE_HEART_SVG = `<svg class="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;

function formatBadgeHtml(text) {
  if (!text) return '';
  if (text.includes('❤️')) {
    const clean = text.replace(/❤️/g, '').trim();
    return `<span>${clean}</span>${BADGE_HEART_SVG}`;
  }
  return text;
}

const STUDIO_CUTOUT_MAP = {
  // American Pizzas (all 9 — 7 rectangular + 2 heart)
  'Makhsos-American.webp': '/images/studio-Makhsos-American.webp',
  'Peperoni-American-Pizza.webp': '/images/test-studio-pepperoni-pizza.webp',
  'Chicken-American-Pizza.webp': '/images/studio-Chicken-American-Pizza.webp',
  'meat-American-Pizza.webp': '/images/test-studio-meat-pizza.webp',
  'Sabzi-American.webp': '/images/studio-Sabzi-American.webp',
  'american-Sosis-mashroom.webp': '/images/studio-american-Sosis-mashroom.webp',
  'Mashroom-Pizza.webp': '/images/studio-Mashroom-Pizza.webp',
  'heart-normal.webp': '/images/studio-heart-normal.webp',
  'heart-peperoni.webp': '/images/studio-heart-peperoni.webp',
  // Family Pizzas (12 studio family cutouts!)
  '4F-Family.webp': '/images/studio-4F-Family.webp',
  'Chicken-family.webp': '/images/studio-Chicken-family.webp',
  'Pepperoni-Chicken-Family.webp': '/images/studio-Pepperoni-Chicken-Family.webp',
  'Chicken-Veg-Family.webp': '/images/studio-Chicken-Veg-Family.webp',
  'Makhsos-Family.webp': '/images/studio-Makhsos-Family.webp',
  'Makhsos-Peperoni-Family.webp': '/images/studio-Makhsos-Peperoni-Family.webp?v=2',
  'Meat-Chicken-Family.webp': '/images/studio-Meat-Chicken-Family.webp',
  'Meat-Makhsos-Family.webp': '/images/studio-Meat-Makhsos-Family.webp',
  'Meat-Pepperoni-Family.webp': '/images/studio-Meat-Pepperoni-Family.webp',
  'Meat-Veg-Family.webp': '/images/studio-Meat-Veg-Family.webp',
  'Vegtables-Family-Pizza.webp': '/images/studio-Vegtables-Family-Pizza.webp?v=2',
  'Makhsos-Veg-Family.webp': '/images/studio-Makhsos-Veg-Family.webp',
  // Italian Pizzas (all 7 complete!)
  'Atish-Italian.webp': '/images/studio-Atish-Italian.webp',
  'Peperoni-Italian.webp': '/images/studio-Peperoni-Italian.webp',
  'Chicken-Italian.webp': '/images/studio-Chicken-Italian.webp',
  'Italian-pizza-crunchy.webp': '/images/studio-Italian-pizza-crunchy.webp?v=2',
  'Steak-Classic-Italian.webp': '/images/studio-Steak-Classic-Italian.webp',
  'Steak-Garlic-Italian.webp': '/images/studio-Steak-Garlic-Italian.webp',
  'Steak-Italian-Pizza.webp': '/images/studio-Steak-Italian-Pizza.webp',
  'Sosis-Mushroom-Italian.webp': '/images/studio-Sosis-Mushroom-Italian.webp',
  'Mushroom-Cheese-Italian.webp': '/images/studio-Mushroom-Cheese-Italian.webp?v=2',
  // Burgers (all 8 complete!)
  'burger.webp': '/images/studio-burger.webp',
  'cheese-burger.webp': '/images/studio-cheese-burger.webp',
  'mashroom-burger.webp': '/images/studio-mashroom-burger.webp',
  'double-cheese-burger.webp': '/images/studio-double-cheese-burger.webp',
  'double-burger.webp': '/images/studio-double-burger.webp',
  'double-Mashroom-burger.webp': '/images/studio-double-Mashroom-burger.webp',
  'atish-burger.webp': '/images/studio-atish-burger.webp',
  'Zinger.webp': '/images/studio-Zinger.webp',
  // Sandwiches (all 6 complete!)
  'Giril.webp': '/images/studio-Giril.webp',
  'Hotdog.webp': '/images/studio-Hotdog.webp',
  'Jambon-Meat.webp': '/images/studio-Jambon-Meat.webp',
  'jambon-sandwhich.webp': '/images/studio-jambon-sandwhich.webp',
  'RoastBeef.webp': '/images/studio-RoastBeef.webp',
  'file.webp': '/images/studio-file.webp',
  // Fried Chicken (all 3 complete!)
  'Crispy-Chicken-Tenders.webp': '/images/studio-Crispy-Chicken-Tenders.webp',
  '4-Crispe.webp': '/images/studio-4-Crispe.webp',
  'Mashroom.webp': '/images/studio-Mashroom.webp',
  // Sides & Salads (all 5 complete!)
  'French-Fries.webp': '/images/studio-French-Fries.webp',
  'Fries-Special.webp': '/images/studio-Fries-Special.webp?v=2',
  'Garlic-Bread.webp': '/images/studio-Garlic-Bread.webp',
  'Salad-Crispy.webp': '/images/studio-Salad-Crispy.webp',
  'Salad-Grilled.webp': '/images/studio-Salad-Grilled.webp',
  'Coleslaw-v2.webp': '/images/studio-Coleslaw-v2.webp',
  // Drinks (all 5 complete!)
  'Big-Coke.webp': '/images/studio-Big-Coke.webp?v=2',
  'Coke.webp': '/images/studio-Coke.webp?v=2',
  'Dogh.webp': '/images/studio-Dogh.webp',
  'HeyDay-Lemon.webp': '/images/studio-HeyDay-Lemon.webp?v=2',
  'Water.webp': '/images/studio-Water.webp'
};

function getCutoutSrc(rawPath) {
  if (!rawPath) return null;
  const filename = String(rawPath).split('/').pop();
  return STUDIO_CUTOUT_MAP[filename] || null;
}

function updateCardShapeUI(item, shapeId) {
  if (!item) return;
  itemSelectedShape[item.id] = shapeId;
  const shape = item.shapes?.find(s => s.id === shapeId) || item.shapes?.[0];
  if (!shape) return;

  const unavailable = isItemUnavailable(item, shape);
  const cardImg = document.getElementById(`card-img-${item.id}`);
  if (cardImg && shape.image) {
    const cutout = getCutoutSrc(shape.image);
    const nextThumb = cutout || getThumbSrc(shape.image);
    if (cardImg.dataset.thumb !== nextThumb) {
      cardImg.dataset.thumb = nextThumb;
      cardImg.src = nextThumb;
      cardImg.className = cutout
        ? `studio-card-img absolute inset-0 m-auto max-w-[96%] max-h-[96%] w-auto h-auto object-contain ${unavailable ? 'studio-unavail-img' : 'group-hover:scale-[1.07]'} transition-transform duration-300`
        : `w-full h-full object-cover rounded-[20px] ${unavailable ? 'studio-unavail-img' : 'group-hover:scale-105'} transition-transform duration-300`;
      const stageEl = cardImg.closest('[data-photo-container]');
      if (stageEl) {
        stageEl.classList.toggle('pt-2', !!cutout);
        stageEl.classList.toggle('px-1', !!cutout);
        stageEl.classList.toggle('overflow-visible', !!cutout);
        stageEl.classList.toggle('overflow-hidden', !cutout);
        stageEl.classList.toggle('rounded-[20px]', !cutout);
      }
    }
  }

  const badgeEl = document.getElementById(`card-badge-${item.id}`);
  if (badgeEl) {
    const text = shape.badge || item.badge || '';
    badgeEl.innerHTML = formatBadgeHtml(text);
    badgeEl.className = text && !unavailable ? 'inline-flex items-center gap-1 flex-shrink-0 text-[9.5px] sm:text-[11px] font-bold text-amber-200/95 whitespace-nowrap' : 'hidden';
  }

  const btnText = document.getElementById(`card-btn-text-${item.id}`);
  if (btnText) {
    btnText.textContent = `افزودن ${shape.shortName || shape.name}`;
  }

  // Update card price dynamically if shape price differs
  const cardPriceEl = document.getElementById(`card-price-${item.id}`);
  if (cardPriceEl) {
    const currentPrice = shape.price || item.price;
    if (currentPrice) cardPriceEl.textContent = formatPrice(currentPrice);
  }

  // Update card dots if present
  item.shapes?.forEach(s => {
    const dot = document.getElementById(`card-dot-${item.id}-${s.id}`);
    if (dot) {
      dot.className = `h-1.5 rounded-full transition-all duration-300 ${s.id === shapeId ? 'bg-amber-400 w-4 shadow' : 'bg-white/40 w-1.5'}`;
    }
  });
}

function openItemModal(item) {
  const modal = document.getElementById('item-modal');
  const box = document.getElementById('item-modal-box');
  const restaurant = menuData?.restaurant || CONFIG;
  if (!modal || !box) return;
  // Item detail opened

  const hasShapes = item.shapes && item.shapes.length > 1;
  let activeShapeId = hasShapes ? (itemSelectedShape[item.id] || item.shapes[0].id) : null;
  let activeShape = hasShapes ? (item.shapes.find(s => s.id === activeShapeId) || item.shapes[0]) : null;
  const getActiveTrayKey = () => (hasShapes && activeShape ? `${item.id}:${activeShape.id}` : item.id);
  const getActiveTrayTitle = () => (hasShapes && activeShape ? `${item.title} (${activeShape.name})` : item.title);
  const getLiveQty = () => orderTray[getActiveTrayKey()] || 0;
  const getIsUnavailable = () => isItemUnavailable(item, activeShape);

  const initialImg = activeShape ? activeShape.image : item.image;
  const cutoutSrc = getCutoutSrc(initialImg);
  const isCutout = !!cutoutSrc;
  const fullSrc = cutoutSrc || getImgSrc(initialImg);
  const thumbSrc = cutoutSrc || getThumbSrc(initialImg);
  let currentPrice = activeShape?.price || item.price;
  const initialUnavailable = getIsUnavailable();
  const initialQty = initialUnavailable ? 0 : getLiveQty();
  const initialBadge = activeShape?.badge || item.badge || '';

  box.classList.add('studio-modal-box');

  box.innerHTML = `
    <div class="relative flex flex-col text-right select-none">
      <!-- Floating Minimal Top Bar (Zero Box) -->
      <div class="flex items-center justify-between gap-2 px-5 pt-4 pb-1.5 relative z-20">
        <div class="flex items-center flex-wrap gap-2.5">
          ${item.isChefRecommendation ? `
            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300/90 whitespace-nowrap">
              <span>⭐</span>
              <span>پیشنهاد سرآشپز</span>
            </span>
          ` : ''}
          <span
            id="modal-badge"
            class="${initialBadge ? 'inline-flex items-center text-[11px] font-bold text-amber-200/90 whitespace-nowrap' : 'hidden'}"
          >
            ${initialBadge}
          </span>
        </div>
        <button 
          type="button"
          id="close-item-modal-btn" 
          aria-label="بستن"
          class="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 hover:text-white flex items-center justify-center transition cursor-pointer flex-shrink-0"
        >
          ${ICONS.close}
        </button>
      </div>

      <!-- Seamless Floating Dish Stage (Zero Divider Line, Continuous Dark Surface) -->
      <div class="${isCutout ? 'studio-modal-stage h-60 sm:h-64 px-6' : 'h-56 sm:h-60 px-5 pt-1 pb-2'} relative w-full flex items-center justify-center select-none" id="modal-photo-container">
        ${thumbSrc ? `
          <img 
            id="modal-main-img"
            src="${thumbSrc}" 
            data-thumb="${thumbSrc}"
            alt="${item.title}" 
            decoding="async"
            class="${isCutout ? 'studio-card-img w-[92%] h-[92%] object-contain' : 'w-full h-full object-cover rounded-[20px] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.85)]'} ${initialUnavailable ? 'studio-unavail-img' : ''} transition-opacity duration-300"
            onerror="if(this.src !== '${fullSrc}' && '${fullSrc}'){this.src='${fullSrc}';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}"
          />
          <div style="display:none;" class="w-full h-full flex flex-col items-center justify-center rounded-[20px] bg-white/[0.03]">
            <span class="text-6xl filter drop-shadow-lg">${item.placeholderIcon || '🍔'}</span>
          </div>
        ` : `
          <div class="w-full h-full flex flex-col items-center justify-center rounded-[20px] studio-modal-stage">
            <span class="text-6xl filter drop-shadow-lg">${item.placeholderIcon || '🔥'}</span>
          </div>
        `}

        <div
          id="modal-unavail-pill"
          class="${initialUnavailable ? 'inline-flex' : 'hidden'} absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 items-center gap-2 px-4 py-1.5 rounded-full bg-[#121216]/90 border border-white/10 shadow-[0_12px_28px_rgba(0,0,0,0.75)] pointer-events-none"
        >
          <span class="w-2 h-2 rounded-full bg-rose-400/90"></span>
          <span class="text-xs sm:text-[13px] font-bold text-zinc-100 whitespace-nowrap tracking-tight">موقتاً ناموجود</span>
        </div>

        ${hasShapes ? `
          <!-- Swipe Dots Indicator -->
          <div class="absolute bottom-4 inset-x-0 flex items-center justify-center gap-1.5 z-20 pointer-events-none">
            ${item.shapes.map(s => `
              <span 
                data-dot-shape="${s.id}"
                class="h-1.5 rounded-full transition-all duration-200 ${s.id === activeShapeId ? 'bg-amber-400 w-5 shadow' : 'bg-white/40 w-1.5'}"
              ></span>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- Unboxed Editorial Details, Option Selector, Live Stepper + Total Price, Smoked Glass Pill CTA -->
      <div class="px-6 pt-2.5 pb-6 flex flex-col text-right">
        <div class="flex items-center justify-between gap-2 mb-2">
          <h3 class="text-xl sm:text-[25px] font-black ${initialUnavailable ? 'text-zinc-300' : 'text-white'} tracking-tight leading-snug" id="modal-title-text">
            ${item.title}
          </h3>
          ${item.tag ? `<span class="text-[10px] font-bold text-red-300 bg-red-500/15 px-2.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">${item.tag}</span>` : ''}
        </div>

        ${item.ingredients && item.categoryId !== 'drinks' ? `
          <p class="text-xs sm:text-[13.5px] text-zinc-400 leading-relaxed font-normal ${hasShapes ? 'mb-5' : 'mb-7'}">
            ${item.ingredients}
          </p>
        ` : `<div class="${hasShapes ? 'mb-3' : 'mb-5'}"></div>`}

        ${hasShapes ? `
          <!-- Centered Compact Pill-Capsule Option Selector (Matches Stepper Circle/Pill DNA) -->
          <div class="flex justify-center mb-5">
            <div class="inline-flex flex-wrap items-center justify-center gap-1 bg-white/[0.06] ${item.shapes.length > 2 ? 'rounded-[22px]' : 'rounded-full'} p-1" id="modal-shapes-group">
              ${item.shapes.map(s => {
                const isActive = s.id === activeShapeId;
                return `
                  <button 
                    type="button" 
                    data-modal-shape-btn="${s.id}"
                    class="px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all duration-150 touch-manipulation select-none cursor-pointer ${isActive ? 'bg-white/[0.13] text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]' : 'bg-transparent text-zinc-400 hover:text-zinc-200'}"
                  >
                    ${s.name}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Live Quantity Stepper & Live Total Price Row (Zero Borders/Lines) -->
        <div class="flex items-center justify-between gap-4 mb-6">
          <!-- Total Price (Right in RTL) -->
          <div class="flex flex-col text-right">
            <span id="modal-price-label" class="text-[11px] text-zinc-400 font-medium mb-0.5">${initialQty > 0 ? 'جمع کل' : 'قیمت'}</span>
            <span id="modal-live-total" class="text-xl sm:text-2xl font-black ${initialUnavailable ? 'text-zinc-500' : 'text-white'} tracking-tight whitespace-nowrap tabular-nums">
              ${currentPrice ? formatPrice(currentPrice * (initialQty > 0 ? initialQty : 1)) : '-'}
            </span>
          </div>

          <!-- Floating Dark Pill Stepper (Left in RTL — Live Synced with Pre-Invoice) -->
          <div id="modal-stepper-wrap" class="${initialUnavailable ? 'hidden' : 'inline-flex'} items-center gap-3.5 bg-white/[0.06] rounded-full p-1.5">
            <button
              type="button"
              id="modal-qty-plus"
              aria-label="افزایش تعداد"
              class="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 text-white flex items-center justify-center transition-transform duration-75 touch-manipulation select-none cursor-pointer [&_svg]:w-4 [&_svg]:h-4 [&_svg]:pointer-events-none"
            >
              ${ICONS.plus}
            </button>
            <span id="modal-qty-val" class="min-w-[20px] text-center text-base font-black text-white tabular-nums select-none">
              ${toPersianDigits(initialQty)}
            </span>
            <button
              type="button"
              id="modal-qty-minus"
              aria-label="کاهش تعداد"
              class="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 text-white flex items-center justify-center transition-transform duration-75 touch-manipulation select-none cursor-pointer disabled:opacity-35 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:pointer-events-none"
              ${initialQty <= 0 ? 'disabled' : ''}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
          </div>

          <span id="modal-unavail-chip" class="${initialUnavailable ? 'inline-flex' : 'hidden'} items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.05] text-zinc-400 text-xs font-bold whitespace-nowrap select-none">
            <span class="w-1.5 h-1.5 rounded-full bg-rose-400/80"></span>
            <span>اتمام موجودی</span>
          </span>
        </div>

        <!-- Borderless Matte Layered Pill CTA (Matches Bottom Dock & Card Steppers) -->
        <button 
          type="button"
          id="modal-add-tray-btn"
          ${initialUnavailable ? 'disabled' : ''}
          class="w-full py-3.5 px-6 rounded-full ${initialUnavailable ? 'bg-white/[0.05] text-zinc-400 cursor-not-allowed' : 'bg-[#26262e] hover:bg-[#32323d] active:scale-[0.98] text-white shadow-[0_14px_30px_-10px_rgba(0,0,0,0.75)] cursor-pointer'} font-bold text-sm sm:text-[15px] flex items-center justify-center gap-2 transition ${initialQty > 0 && !initialUnavailable ? 'ring-1 ring-emerald-400/35' : ''}"
        >
          <span id="modal-btn-icon" class="flex-shrink-0 inline-flex items-center justify-center">
            ${initialUnavailable
              ? '<svg class="w-4 h-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>'
              : (initialQty > 0
                ? '<svg class="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'
                : '<svg class="w-5 h-5 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>')}
          </span>
          <span id="modal-btn-label" class="truncate">
            ${initialUnavailable
              ? 'موقتاً ناموجود'
              : (initialQty > 0
                ? `تایید (${toPersianDigits(initialQty)} عدد در پیش‌فاکتور)`
                : (hasShapes ? `افزودن به سفارش (${activeShape.name})` : 'افزودن به سفارش'))}
          </span>
        </button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');

  const qtyValEl = document.getElementById('modal-qty-val');
  const priceLabelEl = document.getElementById('modal-price-label');
  const liveTotalEl = document.getElementById('modal-live-total');
  const plusBtn = document.getElementById('modal-qty-plus');
  const minusBtn = document.getElementById('modal-qty-minus');
  const stepperWrap = document.getElementById('modal-stepper-wrap');
  const unavailChip = document.getElementById('modal-unavail-chip');
  const unavailPill = document.getElementById('modal-unavail-pill');
  const modalMainImg = document.getElementById('modal-main-img');
  const ctaBtn = document.getElementById('modal-add-tray-btn');
  const ctaIconEl = document.getElementById('modal-btn-icon');
  const ctaLabelEl = document.getElementById('modal-btn-label');

  const BAG_ICON_SVG = '<svg class="w-5 h-5 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';
  const CHECK_ICON_SVG = '<svg class="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  const UNAVAIL_ICON_SVG = '<svg class="w-4 h-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';

  const syncModalQty = () => {
    const unavailable = getIsUnavailable();
    const qty = unavailable ? 0 : getLiveQty();
    if (stepperWrap) {
      stepperWrap.classList.toggle('hidden', unavailable);
      stepperWrap.classList.toggle('inline-flex', !unavailable);
    }
    if (unavailChip) {
      unavailChip.classList.toggle('hidden', !unavailable);
      unavailChip.classList.toggle('inline-flex', unavailable);
    }
    if (unavailPill) {
      unavailPill.classList.toggle('hidden', !unavailable);
      unavailPill.classList.toggle('inline-flex', unavailable);
    }
    if (modalMainImg) {
      modalMainImg.classList.toggle('studio-unavail-img', unavailable);
    }
    if (qtyValEl) qtyValEl.textContent = toPersianDigits(qty);
    if (priceLabelEl) priceLabelEl.textContent = qty > 0 ? 'جمع کل' : 'قیمت';
    if (liveTotalEl) {
      liveTotalEl.classList.toggle('text-zinc-500', unavailable);
      liveTotalEl.classList.toggle('text-white', !unavailable);
      if (currentPrice) {
        liveTotalEl.textContent = formatPrice(currentPrice * (qty > 0 ? qty : 1));
      }
    }
    if (minusBtn) minusBtn.disabled = unavailable || qty <= 0;
    if (plusBtn) plusBtn.disabled = unavailable || qty >= 20;
    if (ctaBtn) {
      ctaBtn.disabled = unavailable;
      ctaBtn.className = `w-full py-3.5 px-6 rounded-full ${unavailable ? 'bg-white/[0.05] text-zinc-400 cursor-not-allowed' : 'bg-[#26262e] hover:bg-[#32323d] active:scale-[0.98] text-white shadow-[0_14px_30px_-10px_rgba(0,0,0,0.75)] cursor-pointer'} font-bold text-sm sm:text-[15px] flex items-center justify-center gap-2 transition ${qty > 0 && !unavailable ? 'ring-1 ring-emerald-400/35' : ''}`;
    }
    if (ctaIconEl) ctaIconEl.innerHTML = unavailable ? UNAVAIL_ICON_SVG : (qty > 0 ? CHECK_ICON_SVG : BAG_ICON_SVG);
    if (ctaLabelEl) {
      ctaLabelEl.textContent = unavailable
        ? 'موقتاً ناموجود'
        : (qty > 0
          ? `تایید (${toPersianDigits(qty)} عدد در پیش‌فاکتور)`
          : (hasShapes && activeShape ? `افزودن به سفارش (${activeShape.name})` : 'افزودن به سفارش'));
    }
  };

  plusBtn?.addEventListener('click', () => {
    if (getIsUnavailable()) return;
    const currentQty = getLiveQty();
    if (currentQty >= 20) return;
    const key = getActiveTrayKey();
    const wasZero = currentQty === 0;
    addItemToTray(key, 1);
    syncModalQty();
    if (wasZero) showToast(`${getActiveTrayTitle()} به پیش‌فاکتور اضافه شد`);
  });

  minusBtn?.addEventListener('click', () => {
    if (getIsUnavailable()) return;
    const currentQty = getLiveQty();
    if (currentQty <= 0) return;
    removeItemFromTray(getActiveTrayKey());
    syncModalQty();
  });

  // Pre-warm unique other shape studio cutouts (and decode async) so switching shapes is 0ms instant!
  if (hasShapes) {
    const uniqueCutouts = new Set(
      item.shapes
        .map(s => getCutoutSrc(s.image) || getThumbSrc(s.image))
        .filter(src => src && src !== thumbSrc)
    );
    uniqueCutouts.forEach(src => {
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = src;
      pre.decode?.().catch(() => {});
    });
  }

  document.getElementById('close-item-modal-btn')?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  if (hasShapes) {
    const modalButtons = Array.from(box.querySelectorAll('[data-modal-shape-btn]'));
    const modalDots = Array.from(box.querySelectorAll('[data-dot-shape]'));
    const imgEl = document.getElementById('modal-main-img');
    const badgeEl = document.getElementById('modal-badge');

    const updateModalShape = (newShapeId) => {
      if (newShapeId === activeShapeId) return;
      activeShapeId = newShapeId;
      itemSelectedShape[item.id] = newShapeId;
      activeShape = item.shapes.find(s => s.id === newShapeId) || item.shapes[0];

      const nextCutout = getCutoutSrc(activeShape.image);
      const shapeThumb = nextCutout || getThumbSrc(activeShape.image);
      if (imgEl && shapeThumb && imgEl.dataset.thumb !== shapeThumb) {
        imgEl.dataset.thumb = shapeThumb;
        imgEl.src = shapeThumb;
        imgEl.className = nextCutout
          ? 'studio-card-img w-[92%] h-[92%] object-contain transition-opacity duration-300'
          : 'w-full h-full object-cover rounded-[20px] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.85)] transition-opacity duration-300';
        const modalStage = document.getElementById('modal-photo-container');
        if (modalStage) {
          modalStage.className = `${nextCutout ? 'studio-modal-stage h-60 sm:h-64 px-6' : 'h-56 sm:h-60 px-5 pt-1 pb-2'} relative w-full flex items-center justify-center select-none`;
        }
      }

      if (badgeEl) {
        const text = activeShape.badge || item.badge || '';
        badgeEl.textContent = text;
        badgeEl.className = text ? 'inline-flex items-center text-[11px] font-bold text-amber-200/90 whitespace-nowrap' : 'hidden';
      }

      for (const dot of modalDots) {
        const isCurrent = dot.dataset.dotShape === newShapeId;
        dot.className = `h-1.5 rounded-full transition-all duration-150 ${isCurrent ? 'bg-amber-400 w-5 shadow' : 'bg-white/40 w-1.5'}`;
      }

      for (const btn of modalButtons) {
        const isCurrent = btn.dataset.modalShapeBtn === newShapeId;
        btn.className = `px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all duration-150 touch-manipulation select-none cursor-pointer ${isCurrent ? 'bg-white/[0.13] text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)]' : 'bg-transparent text-zinc-400 hover:text-zinc-200'}`;
      }

      currentPrice = activeShape.price || item.price;
      syncModalQty();

      requestAnimationFrame(() => updateCardShapeUI(item, newShapeId));
    };

    const toggleModalNextShape = () => {
      const currentIndex = item.shapes.findIndex(s => s.id === activeShapeId);
      const nextIndex = (currentIndex + 1) % item.shapes.length;
      updateModalShape(item.shapes[nextIndex].id);
    };

    modalButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        updateModalShape(btn.dataset.modalShapeBtn);
      });
    });

    let startX = 0;
    const photoContainer = document.getElementById('modal-photo-container');
    photoContainer?.addEventListener('touchstart', (e) => {
      startX = e.changedTouches[0].screenX;
    }, { passive: true });

    photoContainer?.addEventListener('touchend', (e) => {
      const endX = e.changedTouches[0].screenX;
      if (Math.abs(endX - startX) > 40) {
        toggleModalNextShape();
      }
    }, { passive: true });
  }

  document.getElementById('modal-add-tray-btn')?.addEventListener('click', () => {
    if (getIsUnavailable()) return;
    const qty = getLiveQty();
    if (qty === 0) {
      addItemToTray(getActiveTrayKey(), 1);
      showToast(`${getActiveTrayTitle()} به پیش‌فاکتور اضافه شد`);
    }
    modal.classList.add('hidden');
  });
}

function renderMenuItems() {
  const container = document.getElementById('menu-container');
  if (!container || !menuData) return;

  const categories = menuData.categories || [];
  let items = (menuData.items || []).filter(item => !item.isHidden);

  if (searchQuery) {
    const qNorm = normalizePersianText(searchQuery);
    items = items.filter(item => {
      const matchTitle = normalizePersianText(item.title).includes(qNorm);
      const matchIng = item.ingredients && normalizePersianText(item.ingredients).includes(qNorm);
      const cat = categories.find(c => c.id === item.categoryId);
      const matchCat = cat && normalizePersianText(cat.name + ' ' + (cat.title || '')).includes(qNorm);
      return matchTitle || matchIng || matchCat;
    });

    if (items.length === 0) {
      container.innerHTML = `
        <div class="flex flex-col items-center justify-center py-16 text-center text-zinc-400 glass-card rounded-2xl p-6">
          <span class="text-5xl mb-3">🔍</span>
          <p class="text-base font-black text-white">غذایی مطابق «${escapeHtml(searchQuery)}» پیدا نشد!</p>
          <p class="text-xs text-zinc-400 mt-1 mb-4">می‌توانید کلمه دیگری مانند «پیتزا»، «برگر»، «پپرونی» یا «سوخاری» را جستجو فرمایید.</p>
          <button id="reset-search-btn" class="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black text-xs font-black hover:opacity-90 transition shadow-md">
            نمایش کل منو
          </button>
        </div>
      `;
      document.getElementById('reset-search-btn')?.addEventListener('click', () => {
        searchQuery = '';
        const dInput = document.getElementById('desktop-search-input');
        const mInput = document.getElementById('menu-search-input');
        const clearM = document.getElementById('clear-search-btn');
        const clearD = document.getElementById('clear-desktop-search-btn');
        if (dInput) dInput.value = '';
        if (mInput) mInput.value = '';
        if (clearM) clearM.classList.add('hidden');
        if (clearD) clearD.classList.add('hidden');
        renderMenuItems();
      });
      return;
    }

    container.innerHTML = `
      <div class="flex items-center justify-between mb-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs">
        <div class="flex items-center gap-2 text-amber-300 font-bold">
          <span>🔍</span>
          <span>نتایج جستجو برای: «${escapeHtml(searchQuery)}»</span>
          <span class="bg-amber-500 text-black font-black text-[10px] px-2 py-0.5 rounded-full mr-1">
            ${toPersianDigits(items.length)} غذا
          </span>
        </div>
        <button id="reset-search-btn-top" class="text-zinc-400 hover:text-white text-[11px] underline">
          پاک کردن جستجو ✕
        </button>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
        ${items.map((item, idx) => renderFoodCard(item, idx < 4)).join('')}
      </div>
    `;
    document.getElementById('reset-search-btn-top')?.addEventListener('click', () => {
      searchQuery = '';
      const dInput = document.getElementById('desktop-search-input');
      const mInput = document.getElementById('menu-search-input');
      const clearM = document.getElementById('clear-search-btn');
      const clearD = document.getElementById('clear-desktop-search-btn');
      if (dInput) dInput.value = '';
      if (mInput) mInput.value = '';
      if (clearM) clearM.classList.add('hidden');
      if (clearD) clearD.classList.add('hidden');
      renderMenuItems();
    });
    attachCardEvents();
    return;
  }

  const QUICK_FILTERS = [
    { id: 'all', label: 'همه منو' },
    { id: 'featured', label: '★ پیشنهاد سرآشپز' },
    { id: 'heart', label: 'طرح قلبی' },
    { id: 'veggie', label: 'گیاهی' }
  ];
  const VEGGIE_IDS = new Set(['ap-5', 'fp-5']);

  const quickFilterBarHtml = `
    <div class="flex items-center gap-2 overflow-x-auto no-scrollbar mb-6 pb-0.5" role="tablist" aria-label="فیلتر سریع منو">
      ${QUICK_FILTERS.map(f => {
        const isOn = activeQuickFilter === f.id;
        return `
          <button
            type="button"
            data-quick-filter="${f.id}"
            role="tab"
            aria-selected="${isOn ? 'true' : 'false'}"
            class="flex-shrink-0 h-8 px-3.5 rounded-full text-[11px] sm:text-xs font-bold transition cursor-pointer active:scale-95 ${
              isOn
                ? 'bg-gradient-to-l from-[#f97316] to-[#ea580c] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.65)]'
                : 'bg-[#17171d] text-zinc-300 hover:bg-[#22222b] hover:text-white'
            }"
          >
            ${f.label}
          </button>
        `;
      }).join('')}
    </div>
  `;

  if (activeQuickFilter !== 'all') {
    let filtered = items;
    if (activeQuickFilter === 'featured') {
      filtered = items.filter(i => i.isChefRecommendation);
    } else if (activeQuickFilter === 'heart') {
      filtered = items.filter(i => i.shapes?.some(s => s.id === 'heart'));
    } else if (activeQuickFilter === 'veggie') {
      filtered = items.filter(i => VEGGIE_IDS.has(i.id));
    }
    const activeLabel = QUICK_FILTERS.find(f => f.id === activeQuickFilter)?.label || '';
    container.innerHTML = `
      ${quickFilterBarHtml}
      <section class="mb-10">
        <div class="flex items-center justify-between mb-4 pb-2.5 border-b border-white/[0.08]">
          <h2 class="text-base sm:text-lg font-black text-white">${activeLabel}</h2>
          <span class="text-[11px] text-zinc-400 font-semibold">${toPersianDigits(filtered.length)} غذا</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
          ${filtered.map((item, idx) => renderFoodCard(item, idx < 4)).join('')}
        </div>
      </section>
    `;
    container.querySelectorAll('button[data-quick-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeQuickFilter = btn.dataset.quickFilter || 'all';
        renderMenuItems();
      });
    });
    attachCardEvents();
    return;
  }

  container.innerHTML = quickFilterBarHtml + categories.map((category, catIdx) => {
    const categoryItems = items.filter(i => i.categoryId === category.id);
    if (categoryItems.length === 0) return '';

    return `
      <section class="mb-10 scroll-mt-28" id="sec-${category.id}">
        <!-- Section Header -->
        <div class="flex items-center justify-between mb-4 pb-2.5 border-b border-white/[0.08]">
          <div class="flex flex-col text-right">
            <h2 class="text-base sm:text-lg md:text-xl font-black text-white flex items-center gap-2">
              <span>${category.icon}</span>
              <span>${category.title || category.name}</span>
            </h2>
            ${category.subtitle ? `<span class="text-xs text-zinc-400 font-light mt-0.5">${category.subtitle}</span>` : ''}
          </div>
          <span class="bg-[#18181c] text-amber-400 border border-white/[0.08] text-[11px] font-black px-3 py-1 rounded-full flex-shrink-0">
            ${toPersianDigits(categoryItems.length)} غذا
          </span>
        </div>

        <!-- Food Grid (Responsive: 2 cols on mobile, 3 on tablet, 4 on desktop) -->
        <div class="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-7 lg:gap-x-6 lg:gap-y-8">
          ${categoryItems.map((item, itemIdx) => {
            const isTop = catIdx === 0 && itemIdx < 8;
            return renderFoodCard(item, isTop);
          }).join('')}
        </div>
      </section>
    `;
  }).join('');

  container.querySelectorAll('button[data-quick-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeQuickFilter = btn.dataset.quickFilter || 'all';
      renderMenuItems();
    });
  });

  attachCardEvents();
}

function renderFoodCard(item, isTop = false) {
  const unavailable = isItemUnavailable(item);
  const countInTray = unavailable ? 0 : getItemTrayCount(item);
  const hasShapes = item.shapes && item.shapes.length > 1;
  const activeShapeId = hasShapes ? (itemSelectedShape[item.id] || item.shapes[0].id) : 'normal';
  const activeShape = hasShapes ? (item.shapes.find(s => s.id === activeShapeId) || item.shapes[0]) : null;
  const rawImg = activeShape ? activeShape.image : item.image;
  const cutoutSrc = getCutoutSrc(rawImg);
  const isCutout = !!cutoutSrc;
  const fullImgSrc = cutoutSrc || getImgSrc(rawImg);
  const imgSrc = cutoutSrc || getThumbSrc(rawImg);
  const displayPrice = (activeShape && activeShape.price) ? activeShape.price : item.price;
  const badgeText = activeShape?.badge || item.badge;
  const isChef = !!item.isChefRecommendation;
  const loadingAttrs = isTop 
    ? 'loading="eager" fetchpriority="high"' 
    : 'loading="lazy"';

  const shortDesc = (item.ingredients || '')
    .replace(/خمیر پیتزا پنجره ای آمریکایی \(۲۴×۱۸\)،\s*/g, '')
    .replace(/خمیر پیتزا آمریکایی \(۲۴×۱۸\)،\s*/g, '')
    .replace(/خمیر دست‌ساز ایتالیایی،\s*/g, '')
    .trim();

  return `
    <article 
      data-id="${item.id}" 
      class="food-card studio-modern-card rounded-[24px] ${isCutout ? 'overflow-visible' : 'overflow-hidden'} flex flex-col group transition-transform duration-300 ${unavailable ? 'opacity-85' : 'hover:-translate-y-1'} cursor-pointer text-right"
    >
      <!-- Dedicated Unboxed Top Badge Row Above Dish (RTL-Aligned, Zero Overlap) -->
      <div class="flex items-center justify-between gap-2 px-2.5 mb-1 min-h-[20px] select-none pointer-events-none">
        ${isChef ? `
          <span class="inline-flex items-center gap-1 min-w-0 text-[9px] sm:text-[11px] font-bold text-amber-300 whitespace-nowrap">
            ${BADGE_STAR_SVG}
            <span>پیشنهاد سرآشپز</span>
          </span>
        ` : ''}
        <span 
          id="card-badge-${item.id}"
          class="${badgeText && !unavailable ? 'inline-flex items-center gap-1 flex-shrink-0 text-[9.5px] sm:text-[11px] font-bold text-amber-200/95 whitespace-nowrap' : 'hidden'}"
        >
          ${formatBadgeHtml(badgeText || '')}
        </span>
      </div>

      <!-- Borderless Dish Stage (Transparent Card, Zero Box Lines, Cutouts Pop Slightly Proud) -->
      <div 
        class="compact-photo-frame studio-card-stage relative w-full ${isCutout ? 'overflow-visible px-1' : 'overflow-hidden rounded-[20px]'} flex items-center justify-center select-none"
        data-photo-container="${item.id}"
      >
        ${imgSrc ? `
          <img 
            id="card-img-${item.id}"
            src="${imgSrc}" 
            alt="${item.title}" 
            ${loadingAttrs}
            decoding="async"
            class="${isCutout ? `studio-card-img absolute inset-0 m-auto max-w-[96%] max-h-[96%] w-auto h-auto object-contain ${unavailable ? '' : 'group-hover:scale-[1.07]'}` : `w-full h-full object-cover rounded-[20px] ${unavailable ? '' : 'group-hover:scale-105'}`} ${unavailable ? 'studio-unavail-img' : ''} ${isTop ? '' : 'studio-lazy-fade'} transition-transform duration-300"
            onerror="if(this.src !== '${fullImgSrc}' && '${fullImgSrc}'){this.src='${fullImgSrc}';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}"
          />
          <div style="display:none;" class="w-full h-full flex flex-col items-center justify-center rounded-[20px] bg-white/[0.03]">
            <span class="text-3xl filter drop-shadow">${item.placeholderIcon || '🍔'}</span>
          </div>
        ` : `
          <div class="w-full h-full flex flex-col items-center justify-center relative overflow-hidden rounded-[20px]" style="background: radial-gradient(circle at 50% 42%, rgba(245, 158, 11, 0.16) 0%, rgba(234, 88, 12, 0.05) 48%, rgba(24, 24, 28, 0.65) 100%);">
            <span class="text-4xl md:text-5xl filter drop-shadow group-hover:scale-110 transition-transform duration-300">${item.placeholderIcon || '🔥'}</span>
          </div>
        `}

        ${unavailable ? `
          <!-- Centered Editorial Smoked-Glass Out-of-Stock Pill -->
          <span class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#121216]/90 border border-white/10 shadow-[0_10px_24px_rgba(0,0,0,0.75)] pointer-events-none">
            <span class="w-1.5 h-1.5 rounded-full bg-rose-400/90"></span>
            <span class="text-[10px] sm:text-[11px] font-bold text-zinc-100 whitespace-nowrap tracking-tight">ناموجود</span>
          </span>
        ` : ''}

        ${hasShapes ? `
          <!-- Minimal Dots Indicator showing available photo shapes -->
          <div class="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-1.5 z-10 pointer-events-none">
            ${item.shapes.map(s => `
              <span 
                id="card-dot-${item.id}-${s.id}"
                class="h-1.5 rounded-full transition-all duration-300 ${s.id === activeShapeId ? 'bg-amber-400 w-4 shadow' : 'bg-white/40 w-1.5'}"
              ></span>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- Clean Minimal Borderless Card Body (Title + 1-Line Subtitle + Price & Matte Circular / Capsule Stepper) -->
      <div class="px-1.5 sm:px-2 pt-2.5 pb-1 flex flex-col flex-grow text-right">
        <div class="flex items-center justify-between gap-1.5">
          <h3 
            class="text-[13.5px] sm:text-[16px] font-black ${unavailable ? 'text-zinc-400' : 'text-white group-hover:text-amber-300'} transition-colors leading-snug truncate"
            title="${item.title}"
          >
            ${item.title}
          </h3>
          ${item.tag ? `<span class="text-[9px] font-bold text-red-300 bg-red-500/15 px-1.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">${item.tag}</span>` : ''}
        </div>

        <p class="text-[11px] sm:text-xs ${unavailable ? 'text-zinc-500' : 'text-zinc-400'} font-normal truncate mt-0.5 mb-3 min-h-[16px]">
          ${shortDesc || (item.categoryId === 'drinks' ? 'خنک و گوارا' : 'پخت تازه در آتیش')}
        </p>

        <!-- Bottom Row: Price on Right + Matte Circular (+) or Inline (+ 1 -) Capsule on Left -->
        <div class="mt-auto flex items-center justify-between gap-1.5">
          ${displayPrice ? `
            <span id="card-price-${item.id}" class="text-[12.5px] sm:text-[15px] font-black ${unavailable ? 'text-zinc-500' : 'text-amber-400'} whitespace-nowrap tracking-tight">
              ${formatPrice(displayPrice)}
            </span>
          ` : '<span class="text-[10px] text-zinc-500">-</span>'}

          ${unavailable ? `
            <!-- Calm Matte Pill (Unavailable) -->
            <span class="inline-flex items-center px-2.5 sm:px-3 py-1.5 rounded-full bg-white/[0.05] text-zinc-400 text-[10px] sm:text-[11px] font-bold whitespace-nowrap select-none flex-shrink-0">
              ناموجود
            </span>
          ` : `
          <!-- State A: Single Borderless Matte Circular (+) Disc (count === 0) -->
          <button 
            id="card-add-single-${item.id}"
            type="button"
            data-action="add-tray" 
            data-id="${item.id}"
            aria-label="افزودن ${item.title} به سفارش"
            class="${countInTray > 0 ? 'hidden' : 'flex'} w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#24242a] hover:bg-[#32323c] active:scale-90 text-white items-center justify-center transition-all duration-200 flex-shrink-0 cursor-pointer [&_svg]:w-4 [&_svg]:h-4"
          >
            ${ICONS.plus}
          </button>

          <!-- State B: Compact Matte Layered Capsule (+ 1 -) Matching Bottom Dock UI (count > 0) -->
          <div
            id="card-stepper-${item.id}"
            data-card-stepper="${item.id}"
            class="${countInTray > 0 ? 'inline-flex' : 'hidden'} items-center gap-1 sm:gap-1.5 bg-[#24242a] rounded-full p-[3px] sm:p-1 flex-shrink-0"
          >
            <button
              type="button"
              data-action="add-tray"
              data-id="${item.id}"
              aria-label="افزایش تعداد ${item.title}"
              class="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-white/[0.09] hover:bg-white/[0.18] active:scale-90 text-white flex items-center justify-center transition cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5"
            >
              ${ICONS.plus}
            </button>
            <span id="card-stepper-val-${item.id}" class="min-w-[16px] sm:min-w-[18px] text-center text-[11.5px] sm:text-[13px] font-black text-white select-none">
              ${toPersianDigits(countInTray)}
            </span>
            <button
              type="button"
              data-action="sub-tray"
              data-id="${item.id}"
              aria-label="کاهش تعداد ${item.title}"
              class="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-white/[0.09] hover:bg-white/[0.18] active:scale-90 text-zinc-200 hover:text-white flex items-center justify-center transition cursor-pointer [&_svg]:w-3.5 [&_svg]:h-3.5"
            >
              ${ICONS.minus}
            </button>
          </div>
          `}
        </div>
      </div>
    </article>
  `;
}

function attachCardEvents() {
  document.querySelectorAll('.food-card').forEach(card => {
    const id = card.dataset.id;
    const item = menuData.items.find(i => i.id === id);
    if (!item) return;

    let isCardSwiped = false;

    const lazyImg = card.querySelector('.studio-lazy-fade');
    if (lazyImg) {
      if (lazyImg.complete && lazyImg.naturalWidth > 0) {
        lazyImg.classList.add('is-loaded');
      } else {
        const markLoaded = () => lazyImg.classList.add('is-loaded');
        lazyImg.addEventListener('load', markLoaded, { once: true });
        lazyImg.addEventListener('error', markLoaded, { once: true });
      }
    }

    card.addEventListener('click', (e) => {
      if (isCardSwiped) {
        isCardSwiped = false;
        return;
      }
      if (e.target.closest('button[data-action="add-tray"]') || e.target.closest('button[data-action="sub-tray"]') || e.target.closest('[data-card-stepper]') || e.target.closest('a')) {
        return;
      }
      openItemModal(item);
    });

    // Touch swipe & mouse drag on card photo for shape swapping
    if (item.shapes && item.shapes.length > 1) {
      let cardStartX = 0;
      let cardStartY = 0;
      const photoEl = card.querySelector(`[data-photo-container="${item.id}"]`);

      photoEl?.addEventListener('touchstart', (e) => {
        cardStartX = e.changedTouches[0].screenX;
        cardStartY = e.changedTouches[0].screenY;
        isCardSwiped = false;
        // Pre-warm alternate shape cutouts on first touch so card swipe is instant
        if (!photoEl.dataset.prewarmed) {
          photoEl.dataset.prewarmed = '1';
          item.shapes.forEach(s => {
            const nextSrc = getCutoutSrc(s.image) || getThumbSrc(s.image);
            if (nextSrc) {
              const pre = new Image();
              pre.decoding = 'async';
              pre.src = nextSrc;
            }
          });
        }
      }, { passive: true });

      photoEl?.addEventListener('touchend', (e) => {
        const cardEndX = e.changedTouches[0].screenX;
        const cardEndY = e.changedTouches[0].screenY;
        const deltaX = cardEndX - cardStartX;
        const deltaY = cardEndY - cardStartY;
        if (Math.abs(deltaX) > 30 && Math.abs(deltaX) > Math.abs(deltaY)) {
          isCardSwiped = true;
          const currentShape = itemSelectedShape[item.id] || item.shapes[0].id;
          const idx = Math.max(0, item.shapes.findIndex(s => s.id === currentShape));
          const nextShape = item.shapes[(idx + 1) % item.shapes.length].id;
          updateCardShapeUI(item, nextShape);
          setTimeout(() => { isCardSwiped = false; }, 200);
        }
      }, { passive: true });

      // Mouse drag for desktop swipe
      let isMouseDown = false;
      photoEl?.addEventListener('mousedown', (e) => {
        isMouseDown = true;
        cardStartX = e.screenX;
        isCardSwiped = false;
      });

      photoEl?.addEventListener('mouseup', (e) => {
        if (!isMouseDown) return;
        isMouseDown = false;
        const cardEndX = e.screenX;
        if (Math.abs(cardEndX - cardStartX) > 30) {
          isCardSwiped = true;
          const currentShape = itemSelectedShape[item.id] || item.shapes[0].id;
          const idx = Math.max(0, item.shapes.findIndex(s => s.id === currentShape));
          const nextShape = item.shapes[(idx + 1) % item.shapes.length].id;
          updateCardShapeUI(item, nextShape);
          setTimeout(() => { isCardSwiped = false; }, 200);
        }
      });

      photoEl?.addEventListener('mouseleave', () => {
        isMouseDown = false;
      });
    }

    card.querySelectorAll('button[data-action="add-tray"]').forEach(addBtn => {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        let key = id;
        let toastTitle = item.title;
        if (item.shapes && item.shapes.length > 1) {
          const activeShapeId = itemSelectedShape[item.id] || item.shapes[0].id;
          const shape = item.shapes.find(s => s.id === activeShapeId) || item.shapes[0];
          key = `${item.id}:${shape.id}`;
          toastTitle = `${item.title} (${shape.name})`;
        }
        const wasZero = getItemTrayCount(item) === 0;
        addItemToTray(key);
        if (christmasState?.isActive && christmasState?.isNewYearEve) spawnHolidayAddSparkle(addBtn);
        if (wasZero) showToast(`${toastTitle} به لیست اضافه شد`);
      });
    });

    card.querySelectorAll('button[data-action="sub-tray"]').forEach(subBtn => {
      subBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.shapes && item.shapes.length > 1) {
          const activeShapeId = itemSelectedShape[item.id] || item.shapes[0].id;
          const preferredKey = `${item.id}:${activeShapeId}`;
          if (orderTray[preferredKey] > 0) {
            removeItemFromTray(preferredKey);
            return;
          }
          const fallbackShape = item.shapes.find(s => orderTray[`${item.id}:${s.id}`] > 0);
          if (fallbackShape) {
            removeItemFromTray(`${item.id}:${fallbackShape.id}`);
            return;
          }
        }
        removeItemFromTray(id);
      });
    });
  });
}

// PWA Installation & Service Worker Setup
function initPWA() {
  const isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    if (isLocalDev) {
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()));
      if ('caches' in window) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
    } else {
      // Never force-reload on controllerchange: HTML is already Network-First in sw.js,
      // so forcing reload mid-visit restarts the opening fire intro for returning users!
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').then(reg => {
          reg.update();
        }).catch(err => {
          console.log('SW registration error:', err);
        });
      });
    }
  }

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) {
    document.getElementById('pwa-banner-install-btn')?.classList.add('hidden');
    return;
  }

  const isIOS = /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase());
  const headerInstallBtn = document.getElementById('btn-install-pwa');
  const banner = document.getElementById('pwa-install-banner');
  const bannerInstallBtn = document.getElementById('pwa-banner-install-btn');
  const bannerCloseBtn = document.getElementById('pwa-banner-close-btn');
  const iosModal = document.getElementById('ios-install-modal');
  const closeIosBtn = document.getElementById('close-ios-modal-btn');
  const confirmIosBtn = document.getElementById('confirm-ios-modal-btn');

  // On iOS, show install buttons since beforeinstallprompt doesn't fire on iOS Safari
  if (isIOS) {
    headerInstallBtn?.classList.remove('hidden');
    headerInstallBtn?.classList.add('flex');
    banner?.classList.remove('hidden');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    headerInstallBtn?.classList.remove('hidden');
    headerInstallBtn?.classList.add('flex');
    banner?.classList.remove('hidden');
  });

  const handleInstallClick = async () => {
    if (isIOS) {
      iosModal?.classList.remove('hidden');
      return;
    }

    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        headerInstallBtn?.classList.add('hidden');
        banner?.classList.add('hidden');
        showToast('اپلیکیشن با موفقیت نصب شد');
      }
      deferredInstallPrompt = null;
    } else {
      showToast('برای نصب، از منوی مرورگر گزینه Add to Home Screen را بزنید.');
    }
  };

  headerInstallBtn?.addEventListener('click', handleInstallClick);
  bannerInstallBtn?.addEventListener('click', handleInstallClick);
  bannerCloseBtn?.addEventListener('click', () => {
    banner?.classList.add('hidden');
  });

  closeIosBtn?.addEventListener('click', () => {
    iosModal?.classList.add('hidden');
  });
  confirmIosBtn?.addEventListener('click', () => {
    iosModal?.classList.add('hidden');
  });
  iosModal?.addEventListener('click', (e) => {
    if (e.target === iosModal) iosModal.classList.add('hidden');
  });
}

// Initialize Application (images load strictly on-demand via native lazy loading to keep S3/CDN requests minimal)
renderApp();
updateTrayUI();
initPWA();
