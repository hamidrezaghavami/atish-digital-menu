/**
 * Atish Staff POS — Accounting & AI Receipt Scanner Module
 * - Client-side image compression (~1024px JPEG) to minimize Gemini Free Tier tokens & Iran mobile bandwidth
 * - Supports full handwritten/printed Persian invoices AND card-reader POS slips (e.g. بازار میوه)
 * - 1-click genuine 4-sheet Persian RTL .xlsx export matching Atish's accountant structure
 */

import { IS_DEMO } from './mock-api.js';
import { downloadMonthlyAccountingXlsx } from './xlsx-export.js';

const ACC_STORAGE_KEY = 'atish_staff_accounting_v2';

export const COGS_CATEGORIES = [
  'بوداغی',
  'سبزیجات (تره‌بار)',
  'گوشت',
  'مرغ',
  'سیب‌زمینی و پنیر',
  'نان',
  'نوشابه، آب معدنی و دلستر',
  'آرد',
  'ادویه',
  'بسته‌بندی و ملزومات',
];

export const OVERHEAD_CATEGORIES = [
  'خرید متفرقه',
  'هزینه‌های ماهی یکبار',
];

const JALALI_MONTHS = [
  { key: '1405-09', label: 'آذر ۱۴۰۵' },
  { key: '1405-08', label: 'آبان ۱۴۰۵' },
  { key: '1405-07', label: 'مهر ۱۴۰۵' },
  { key: '1405-10', label: 'دی ۱۴۰۵' },
  { key: '1405-11', label: 'بهمن ۱۴۰۵' },
  { key: '1405-12', label: 'اسفند ۱۴۰۵' },
];

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function toFa(v) {
  return String(v ?? '').replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function toEnDigits(str) {
  return String(str ?? '')
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}
function formatRial(n) {
  const num = Math.round(Number(n) || 0);
  return `${toFa(num.toLocaleString('en-US'))} ریال`;
}
function formatToman(rial) {
  const t = Math.round((Number(rial) || 0) / 10);
  return `${toFa(t.toLocaleString('en-US'))} تومان`;
}
function parseMoneyInput(val) {
  return Number(toEnDigits(val).replace(/\D/g, '')) || 0;
}
function formatMoneyInput(val) {
  const digits = toEnDigits(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('en-US');
}

function createSeedAccountingState() {
  return {
    selectedMonth: '1405-08',
    monthlyMeta: {
      '1405-08': { salesRial: 22871222860, payrollRial: 3264866667 },
    },
    entries: [
      {
        id: 'acc-seed-1',
        month: '1405-08',
        date: '1405/08/20',
        vendor: 'پروتئین میلاد',
        section: 'cogs',
        category: 'مرغ',
        docType: 'invoice',
        items: 'شنیسل سینه مرغ — ۳۰ کیلوگرم',
        amountRial: 174000000,
        createdAt: Date.now() - 86400000 * 3,
      },
      {
        id: 'acc-seed-2',
        month: '1405-08',
        date: '1405/08/21',
        vendor: 'علی قصاب (گوشت اختیاریه)',
        section: 'cogs',
        category: 'گوشت',
        docType: 'pos',
        items: 'رسید کارتخوان — خرید گوشت گوساله',
        amountRial: 390000000,
        createdAt: Date.now() - 86400000 * 2,
      },
      {
        id: 'acc-seed-3',
        month: '1405-08',
        date: '1405/08/22',
        vendor: 'بوداغی',
        section: 'cogs',
        category: 'بوداغی',
        docType: 'invoice',
        items: 'پپرونی، هات داگ، پنیر، ژامبون، سس، زیتون',
        amountRial: 394123500,
        createdAt: Date.now() - 86400000,
      },
      {
        id: 'acc-seed-4',
        month: '1405-08',
        date: '1405/08/23',
        vendor: 'میدان میوه و تره‌بار',
        section: 'cogs',
        category: 'سبزیجات (تره‌بار)',
        docType: 'pos',
        items: 'رسید کارتخوان — گوجه، کاهو، فلفل دلمه، قارچ',
        amountRial: 42500000,
        createdAt: Date.now() - 3600000 * 5,
      },
      {
        id: 'acc-seed-5',
        month: '1405-08',
        date: '1405/08/25',
        vendor: 'اسنپ‌فود و قبوض ماهانه',
        section: 'overhead',
        category: 'هزینه‌های ماهی یکبار',
        docType: 'invoice',
        items: 'پورسانت اسنپ، برق، گاز، آب و اینترنت',
        amountRial: 2698424348,
        createdAt: Date.now() - 3600000 * 2,
      },
    ],
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(ACC_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  const fresh = createSeedAccountingState();
  saveState(fresh);
  return fresh;
}

function saveState(state) {
  localStorage.setItem(ACC_STORAGE_KEY, JSON.stringify(state));
}

/**
 * Compresses any mobile camera/gallery receipt image to <=1024px JPEG (~120KB)
 * for super-fast Iran upload and minimal Gemini Free Tier token usage.
 */
function compressReceiptImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن تصویر'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('فرمت تصویر نامعتبر است'));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const sizeKb = Math.round((dataUrl.length * 3) / 4 / 1024);
        resolve({ dataUrl, base64: dataUrl.split(',')[1], sizeKb, width, height });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Localhost smart demo samples (replaced by live /api/staff/accounting/scan once Gemini API key is connected)
const DEMO_SCAN_PRESETS = [
  {
    date: '1405/08/26',
    vendor: 'پروتئین میلاد',
    section: 'cogs',
    category: 'مرغ',
    docType: 'invoice',
    items: 'شنیسل سینه مرغ ۳۰ کیلوگرم (فی ۵,۸۰۰,۰۰۰ ریال)',
    amountRial: 174000000,
  },
  {
    date: '1405/08/27',
    vendor: 'علی قصاب — گوشت اختیاریه',
    section: 'cogs',
    category: 'گوشت',
    docType: 'pos',
    items: 'رسید کارتخوان سپهر — خرید گوشت (بانک ملت)',
    amountRial: 390000000,
  },
  {
    date: '1405/08/28',
    vendor: 'میدان میوه و تره‌بار',
    section: 'cogs',
    category: 'سبزیجات (تره‌بار)',
    docType: 'pos',
    items: 'رسید کارتخوان — سبزیجات و صیفی‌جات تازه',
    amountRial: 38500000,
  },
  {
    date: '1405/08/29',
    vendor: 'بوداغی',
    section: 'cogs',
    category: 'بوداغی',
    docType: 'invoice',
    items: 'پپرونی، هات داگ، پنیر پیتزا، ژامبون گوشت، سس، زیتون',
    amountRial: 394123500,
  },
];
let demoScanIdx = 0;

async function scanReceiptWithAI(base64, hintCategory = '') {
  if (IS_DEMO) {
    // Realistic 750ms simulation on localhost before Gemini API key is connected
    await new Promise((r) => setTimeout(r, 750));
    const sample = DEMO_SCAN_PRESETS[demoScanIdx % DEMO_SCAN_PRESETS.length];
    demoScanIdx++;
    return {
      ok: true,
      demo: true,
      data: {
        ...sample,
        category: hintCategory || sample.category,
      },
    };
  }

  const token = localStorage.getItem('atish_staff_device_token_v1');
  const res = await fetch('https://atish-api.hamidrghavami-srvao.arvanedge.ir/api/staff/accounting/scan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ imageBase64: base64, hintCategory }),
  });
  return res.json().catch(() => ({ ok: false, error: 'پاسخ نامعتبر از سرور هوش مصنوعی' }));
}

export function initAccountingTab({ announce }) {
  const root = document.getElementById('tab-accounting');
  if (!root) return;

  let state = loadState();
  let filterSection = 'all';

  const monthSelect = document.getElementById('acc-month-select');
  const exportBtn = document.getElementById('acc-export-xlsx-btn');
  const dropzone = document.getElementById('acc-dropzone');
  const fileInput = document.getElementById('acc-file-input');
  const scanStatus = document.getElementById('acc-scan-status');
  const previewWrap = document.getElementById('acc-preview-wrap');
  const previewImg = document.getElementById('acc-preview-img');
  const previewMeta = document.getElementById('acc-preview-meta');

  const form = document.getElementById('acc-entry-form');
  const dateInput = document.getElementById('acc-date');
  const vendorInput = document.getElementById('acc-vendor');
  const categorySelect = document.getElementById('acc-category');
  const docTypeSelect = document.getElementById('acc-doctype');
  const amountInput = document.getElementById('acc-amount');
  const tomanHint = document.getElementById('acc-toman-hint');
  const itemsInput = document.getElementById('acc-items');

  const kpiCogs = document.getElementById('acc-kpi-cogs');
  const kpiOverhead = document.getElementById('acc-kpi-overhead');
  const kpiTotal = document.getElementById('acc-kpi-total');
  const kpiCount = document.getElementById('acc-kpi-count');
  const staffTodayPill = document.getElementById('acc-staff-today-pill');
  const listEl = document.getElementById('acc-entries-list');
  const salesInput = document.getElementById('acc-sales-rial');
  const payrollInput = document.getElementById('acc-payroll-rial');
  const profitPreview = document.getElementById('acc-profit-preview');
  const demoSampleBtn = document.getElementById('acc-demo-scan-btn');
  const ownerPane = document.getElementById('owner-tab-accounting') || document;

  // Populate months
  monthSelect.innerHTML = JALALI_MONTHS.map(
    (m) => `<option value="${m.key}" ${m.key === state.selectedMonth ? 'selected' : ''}>${m.label}</option>`
  ).join('');

  function inferSection(cat) {
    return OVERHEAD_CATEGORIES.includes(cat) ? 'overhead' : 'cogs';
  }

  function populateCategories(selectedVal = '') {
    categorySelect.innerHTML = `
      <optgroup label="مواد مصرفی">
        ${COGS_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
      </optgroup>
      <optgroup label="سربار و هزینه‌ها">
        ${OVERHEAD_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
      </optgroup>
    `;
    if (selectedVal && [...COGS_CATEGORIES, ...OVERHEAD_CATEGORIES].includes(selectedVal)) {
      categorySelect.value = selectedVal;
    }
  }

  function updateTomanHint() {
    const raw = Number(toEnDigits(amountInput.value).replace(/\D/g, '')) || 0;
    tomanHint.textContent = raw > 0 ? `معادل ${formatToman(raw)}` : 'مبلغ را به ریال وارد کنید (مانند رسید کارتخوان)';
  }

  function getCurrentMonthEntries() {
    return state.entries.filter((e) => e.month === state.selectedMonth);
  }

  function renderAll() {
    const monthEntries = getCurrentMonthEntries();
    const cogsSum = monthEntries
      .filter((e) => e.section !== 'overhead')
      .reduce((s, e) => s + (Number(e.amountRial) || 0), 0);
    const ovSum = monthEntries
      .filter((e) => e.section === 'overhead')
      .reduce((s, e) => s + (Number(e.amountRial) || 0), 0);
    const grand = cogsSum + ovSum;

    kpiCogs.textContent = formatRial(cogsSum);
    kpiOverhead.textContent = formatRial(ovSum);
    kpiTotal.textContent = formatRial(grand);
    kpiCount.textContent = `${toFa(monthEntries.length)} سند`;
    const todayStr = new Date().toDateString();
    const todayUploads = state.entries.filter((e) => new Date(e.createdAt).toDateString() === todayStr).length;
    if (staffTodayPill) {
      staffTodayPill.textContent = `امروز ${toFa(todayUploads)} فاکتور ارسال شده`;
    }
    const bentoInv = document.getElementById('bento-invoices-count');
    if (bentoInv) {
      bentoInv.textContent = toFa(todayUploads);
    }

    const meta = state.monthlyMeta[state.selectedMonth] || { salesRial: 0, payrollRial: 0 };
    if (document.activeElement !== salesInput) salesInput.value = meta.salesRial ? formatMoneyInput(meta.salesRial) : '';
    if (document.activeElement !== payrollInput) payrollInput.value = meta.payrollRial ? formatMoneyInput(meta.payrollRial) : '';

    const sales = Number(meta.salesRial) || 0;
    const payroll = Number(meta.payrollRial) || 0;
    if (sales > 0) {
      const net = sales - cogsSum - payroll - ovSum;
      const pct = ((net / sales) * 100).toFixed(1);
      profitPreview.innerHTML = `سود خالص تخمینی: <strong class="${net >= 0 ? 'acc-pos' : 'acc-neg'}">${formatRial(net)} (${toFa(pct)}٪)</strong>`;
    } else {
      profitPreview.textContent = 'فروش و حقوق ماهانه را وارد کنید تا شیت «سود و زیان» اکسل خودکار محاسبه شود.';
    }

    const visible = monthEntries.filter((e) => {
      if (filterSection === 'all') return true;
      return filterSection === 'overhead' ? e.section === 'overhead' : e.section !== 'overhead';
    });

    if (!visible.length) {
      listEl.innerHTML = `<div class="empty-log">هنوز فاکتوری برای این ماه ثبت نشده است — از بالا عکس فاکتور را بفرستید یا دستی ثبت کنید.</div>`;
      return;
    }

    listEl.innerHTML = visible
      .map(
        (e) => `
      <div class="acc-row">
        <div class="acc-row-main">
          <div class="acc-row-top">
            <span class="acc-badge ${e.section === 'overhead' ? 'acc-badge--ov' : 'acc-badge--cogs'}">
              ${e.section === 'overhead' ? 'سربار' : 'مواد مصرفی'}
            </span>
            <span class="acc-cat-pill">${escapeHtml(e.category)}</span>
            <span class="acc-doc-pill">${e.docType === 'pos' ? '💳 کارتخوان' : '🧾 فاکتور'}</span>
            <span class="acc-date" dir="ltr">${escapeHtml(toFa(e.date || ''))}</span>
          </div>
          <div class="acc-vendor">${escapeHtml(e.vendor || 'بدون نام فروشنده')}</div>
          ${e.items ? `<div class="acc-items">${escapeHtml(e.items)}</div>` : ''}
        </div>
        <div class="acc-row-side">
          <div class="acc-amount">${escapeHtml(formatRial(e.amountRial))}</div>
          <div class="acc-toman-sub">${escapeHtml(formatToman(e.amountRial))}</div>
          <button type="button" class="acc-del-btn" data-acc-del="${escapeHtml(e.id)}" aria-label="حذف سند">حذف</button>
        </div>
      </div>
    `
      )
      .join('');
  }

  async function handleFile(file) {
    if (!file) return;
    scanStatus.hidden = false;
    scanStatus.className = 'acc-scan-status is-loading';
    scanStatus.textContent = 'در حال فشرده‌سازی کم‌حجم و خواندن فاکتور با هوش مصنوعی...';

    try {
      const compressed = await compressReceiptImage(file);
      previewImg.src = compressed.dataUrl;
      previewMeta.textContent = `فشرده‌شده برای اینترنت ایران: ${toFa(compressed.sizeKb)} کیلوبایت (${toFa(compressed.width)}×${toFa(compressed.height)})`;
      previewWrap.hidden = false;

      const res = await scanReceiptWithAI(compressed.base64, '');
      if (res.ok && res.data) {
        fillFormFromExtraction(res.data);
        scanStatus.className = 'acc-scan-status is-ok';
        scanStatus.textContent = res.demo
          ? '✅ پیش‌نمایش استخراج هوشمند (حالت دمو لوکال) — اعداد را بررسی و «ثبت فاکتور» را بزنید.'
          : '✅ فاکتور توسط Gemini خوانده شد — در ۳ ثانیه بررسی و «ثبت فاکتور» را بزنید.';
        announce('اطلاعات فاکتور استخراج شد و آماده بررسی است.');
      } else {
        scanStatus.className = 'acc-scan-status is-err';
        scanStatus.textContent = res.error || 'خطا در خواندن تصویر — می‌توانید دستی وارد کنید.';
      }
    } catch (err) {
      scanStatus.className = 'acc-scan-status is-err';
      scanStatus.textContent = err.message || 'خطا در پردازش تصویر';
    }
  }

  function fillFormFromExtraction(d) {
    dateInput.value = d.date || '1405/08/28';
    vendorInput.value = d.vendor || '';
    populateCategories(d.category);
    docTypeSelect.value = d.docType === 'pos' ? 'pos' : 'invoice';
    amountInput.value = d.amountRial ? formatMoneyInput(d.amountRial) : '';
    itemsInput.value = d.items || '';
    updateTomanHint();
  }

  // Quick-preset chips for POS slips without receipts (بازار میوه، قصابی، نانوایی...)
  root.querySelectorAll('[data-acc-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { accQuick, accVendor } = btn.dataset;
      populateCategories(accQuick);
      docTypeSelect.value = 'pos';
      if (accVendor && !vendorInput.value.trim()) vendorInput.value = accVendor;
      if (!dateInput.value.trim()) dateInput.value = `${state.selectedMonth.replace('-', '/')}/28`;
      amountInput.focus();
    });
  });

  if (IS_DEMO && demoSampleBtn) {
    demoSampleBtn.hidden = false;
    demoSampleBtn.addEventListener('click', async () => {
      scanStatus.hidden = false;
      scanStatus.className = 'acc-scan-status is-loading';
      scanStatus.textContent = 'در حال شبیه‌سازی اسکن فاکتور با Gemini...';
      const res = await scanReceiptWithAI('', '');
      if (res.ok && res.data) {
        fillFormFromExtraction(res.data);
        scanStatus.className = 'acc-scan-status is-ok';
        scanStatus.textContent = '✅ نمونه فاکتور واقعی بارگذاری شد — مبلغ را چک کنید و «ثبت فاکتور» را بزنید.';
      }
    });
  }

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.[0]) handleFile(fileInput.files[0]);
    fileInput.value = '';
  });

  amountInput.addEventListener('input', () => {
    amountInput.value = formatMoneyInput(amountInput.value);
    updateTomanHint();
  });

  monthSelect.addEventListener('change', () => {
    state.selectedMonth = monthSelect.value;
    saveState(state);
    renderAll();
  });

  ownerPane.querySelectorAll('[data-acc-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterSection = btn.dataset.accFilter;
      ownerPane.querySelectorAll('[data-acc-filter]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      renderAll();
    });
  });

  [salesInput, payrollInput].forEach((inp) => {
    inp.addEventListener('input', () => {
      inp.value = formatMoneyInput(inp.value);
      if (!state.monthlyMeta[state.selectedMonth]) {
        state.monthlyMeta[state.selectedMonth] = { salesRial: 0, payrollRial: 0 };
      }
      state.monthlyMeta[state.selectedMonth].salesRial = parseMoneyInput(salesInput.value);
      state.monthlyMeta[state.selectedMonth].payrollRial = parseMoneyInput(payrollInput.value);
      saveState(state);
      renderAll();
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const amountRial = Number(toEnDigits(amountInput.value).replace(/\D/g, '')) || 0;
    if (!amountRial) {
      amountInput.focus();
      return;
    }
    const entry = {
      id: `acc-${Date.now()}`,
      month: state.selectedMonth,
      date: dateInput.value.trim() || `${state.selectedMonth.replace('-', '/')}/01`,
      vendor: vendorInput.value.trim() || 'فروشنده متفرقه',
      section: inferSection(categorySelect.value),
      category: categorySelect.value,
      docType: docTypeSelect.value === 'pos' ? 'pos' : 'invoice',
      items: itemsInput.value.trim(),
      amountRial,
      createdAt: Date.now(),
    };
    state.entries.unshift(entry);
    saveState(state);
    form.reset();
    populateCategories();
    previewWrap.hidden = true;
    scanStatus.hidden = false;
    scanStatus.className = 'acc-scan-status is-ok';
    scanStatus.textContent = `✅ سند «${entry.vendor}» به مبلغ ${formatRial(entry.amountRial)} ثبت شد.`;
    updateTomanHint();
    renderAll();
    announce('فاکتور در دفتر ماهانه ثبت شد.');
  });

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-acc-del]');
    if (!btn) return;
    const id = btn.dataset.accDel;
    state.entries = state.entries.filter((x) => x.id !== id);
    saveState(state);
    renderAll();
  });

  exportBtn.addEventListener('click', () => {
    const monthObj = JALALI_MONTHS.find((m) => m.key === state.selectedMonth) || {
      key: state.selectedMonth,
      label: state.selectedMonth,
    };
    const meta = state.monthlyMeta[state.selectedMonth] || { salesRial: 0, payrollRial: 0 };
    downloadMonthlyAccountingXlsx({
      monthLabel: monthObj.label,
      fileSlug: monthObj.key,
      entries: getCurrentMonthEntries(),
      cogsCategories: COGS_CATEGORIES,
      overheadCategories: OVERHEAD_CATEGORIES,
      monthlySalesRial: meta.salesRial || 0,
      monthlyPayrollRial: meta.payrollRial || 0,
    });
    announce(`فایل اکسل ${monthObj.label} دانلود شد.`);
  });

  // Initial render
  populateCategories();
  updateTomanHint();
  renderAll();
}
