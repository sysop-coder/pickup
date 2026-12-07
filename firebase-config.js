/**
 * 臺中市立豐東國民中學 — 定期考領卷防呆系統
 * 共用設定檔與核心運算模組 (firebase-config.js)
 */

window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCEANezlDba2MpyVy59bL_gtFyMNuXzKUU",
  authDomain: "pickup-7e884.firebaseapp.com",
  databaseURL: "https://pickup-7e884-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pickup-7e884",
  storageBucket: "pickup-7e884.firebasestorage.app",
  messagingSenderId: "994121111601",
  appId: "1:994121111601:web:98df36730e9cb8f2249d10"
};

window.ExamCore = (function () {
  // 段考作息表（第一～七節，不含第八節；依「考前固定提前 M 分鐘」自動切換）
  const DEFAULT_ADVANCE_MINUTES = 35;
  const BELL_SCHEDULE = [
    { period: 1, label: '第一節', examStart: '08:20', examTime: '08:20～09:05' },
    { period: 2, label: '第二節', examStart: '09:15', examTime: '09:15～10:00' },
    { period: 3, label: '第三節', examStart: '10:10', examTime: '10:10～10:55' },
    { period: 4, label: '第四節', examStart: '11:05', examTime: '11:05～11:50' },
    { period: 5, label: '第五節', examStart: '13:15', examTime: '13:15～14:00' },
    { period: 6, label: '第六節', examStart: '14:10', examTime: '14:10～14:55' },
    { period: 7, label: '第七節', examStart: '15:10', examTime: '15:10～15:55' }
  ];

  const DAYS = ['週一', '週二', '週三', '週四', '週五'];
  const PERIOD_MAP = {
    '第一節': 1, '第二節': 2, '第三節': 3, '第四節': 4,
    '第五節': 5, '第六節': 6, '第七節': 7
  };
  const GRADE_MAP = { '七年級': 7, '八年級': 8, '九年級': 9 };
  const DEFAULT_CLASS_COUNTS = { 7: 22, 8: 24, 9: 28 };

  function isFirebaseConfigured() {
    const cfg = window.FIREBASE_CONFIG;
    return !!(cfg && cfg.databaseURL && !cfg.databaseURL.includes('YOUR_PROJECT_ID'));
  }

  let db = null;
  function initFirebase() {
    if (!isFirebaseConfigured()) return null;
    if (typeof firebase === 'undefined') return null;
    if (!firebase.apps.length) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    db = firebase.database();
    return db;
  }

  function getTodayDateStr(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getDayNameFromDate(dateStr) {
    const parts = dateStr.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const idx = d.getDay();
    if (idx >= 1 && idx <= 5) return DAYS[idx - 1];
    return '週一';
  }

  function getCurrentTimeStr(d = new Date()) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function normalizeAdvanceMinutes(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return DEFAULT_ADVANCE_MINUTES;
    return Math.min(50, Math.max(5, Math.round(n)));
  }

  function getSwitchTimeStr(slot, advanceMinutes = DEFAULT_ADVANCE_MINUTES) {
    const adv = normalizeAdvanceMinutes(advanceMinutes);
    const [h, m] = slot.examStart.split(':').map(Number);
    const total = Math.max(0, h * 60 + m - adv);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function getAutoPeriod(d = new Date(), advanceMinutes = DEFAULT_ADVANCE_MINUTES) {
    const adv = normalizeAdvanceMinutes(advanceMinutes);
    const curMin = d.getHours() * 60 + d.getMinutes();
    let active = 1;
    for (const slot of BELL_SCHEDULE) {
      const [h, m] = slot.examStart.split(':').map(Number);
      const switchMin = h * 60 + m - adv;
      if (curMin >= switchMin) {
        active = slot.period;
      }
    }
    return active;
  }

  function formatShift(shift) {
    const s = Number(shift) || 0;
    if (s === 0) return '0（原班）';
    return s > 0 ? `+${s} 班` : `${s} 班`;
  }

  function getAllClassCodes(classCounts) {
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const list = [];
    [7, 8, 9].forEach(g => {
      const n = Number(counts[g] || counts[String(g)] || 0);
      for (let i = 1; i <= n; i++) {
        list.push(`${g}${String(i).padStart(2, '0')}`);
      }
    });
    return list;
  }

  function isValidClassCode(code, classCounts) {
    if (!/^[789]\d{2}$/.test(String(code))) return false;
    const g = Number(code[0]);
    const num = Number(code.slice(1));
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const maxN = Number(counts[g] || counts[String(g)] || 0);
    return num >= 1 && num <= maxN;
  }

  /**
   * 根據目標考卷袋班級、位移規則與請假代課表，計算實際監考老師
   */
  function resolveInvigilator({
    targetClass,
    day,
    period,
    shift,
    schedule,
    classCounts,
    substitutes
  }) {
    const code = String(targetClass).trim();
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    if (!isValidClassCode(code, counts)) {
      return { error: `查無此班級代碼：${code}` };
    }
    const grade = Number(code[0]);
    const cNum = Number(code.slice(1));
    const N = Number(counts[grade] || counts[String(grade)] || 22);
    const delta = Number(shift) || 0;

    // 循環反推原課表班級
    const origNum = (((cNum - 1 - delta) % N) + N) % N + 1;
    const origClass = `${grade}${String(origNum).padStart(2, '0')}`;

    const dayData = (schedule && schedule[day]) || {};
    const periodData = dayData[String(period)] || dayData[period] || {};
    const base = periodData[origClass] || null;

    const origTeacher = base ? base.t : '（課表無資料）';
    const subject = base ? base.s : '';

    // 檢查「依請假老師自動換算」代課
    const subByTeacherPeriod = substitutes && substitutes.byTeacher &&
      (substitutes.byTeacher[String(period)] || substitutes.byTeacher[period]);
    const subByTeacherAll = substitutes && substitutes.byTeacher && substitutes.byTeacher['ALL'];

    const replacedBy = (subByTeacherPeriod && subByTeacherPeriod[origTeacher]) ||
                       (subByTeacherAll && subByTeacherAll[origTeacher]);

    if (replacedBy) {
      return {
        targetClass: code,
        grade,
        origClass,
        origTeacher,
        subject,
        invigilator: replacedBy,
        isSub: true,
        subNote: `原 ${origClass} ${subject}（${origTeacher} 請假）`
      };
    }

    // 正常任課位移
    return {
      targetClass: code,
      grade,
      origClass,
      origTeacher,
      subject,
      invigilator: origTeacher,
      isSub: false,
      subNote: base ? `原 ${origClass} ${subject} 任課` : '此節尚無匯入課表'
    };
  }

  /**
   * 取得當前生效的節次規則（位移量 + 考試年級）
   * 優先順序：即時手動微調(liveOverride) > 當日全校統一預排(dayPlans[dateStr]) > 預設(+1, 全年級)
   */
  function getEffectivePeriodRule({ dateStr, period, liveOverride, dayPlans }) {
    const defaultRule = { shift: 1, examGrades: { 7: true, 8: true, 9: true }, source: 'default' };
    if (liveOverride && liveOverride.date === dateStr && Number(liveOverride.period) === Number(period)) {
      return {
        shift: Number(liveOverride.shift ?? 1),
        examGrades: liveOverride.examGrades || { 7: true, 8: true, 9: true },
        source: 'live'
      };
    }
    const dayPlan = dayPlans && dayPlans[dateStr];
    if (dayPlan) {
      if (dayPlan.shift !== undefined || dayPlan.examGrades !== undefined) {
        return {
          shift: Number(dayPlan.shift ?? 1),
          examGrades: dayPlan.examGrades || { 7: true, 8: true, 9: true },
          source: 'plan'
        };
      }
      const pPlan = dayPlan[String(period)] || dayPlan[period];
      if (pPlan) {
        return {
          shift: Number(pPlan.shift ?? 1),
          examGrades: pPlan.examGrades || { 7: true, 8: true, 9: true },
          source: 'plan'
        };
      }
    }
    return defaultRule;
  }

  /**
   * 取得教師辦公室／分機顯示文字（例如：圖書館/5503）
   */
  function getExtensionLabel(teacherName, extensions) {
    if (!teacherName || !extensions) return '';
    const info = extensions[String(teacherName).trim()];
    if (!info) return '';
    if (typeof info === 'string') return info;
    const loc = (info.loc || '').trim();
    const ext = (info.ext || '').trim();
    if (loc && ext) return `${loc}/${ext}`;
    return loc || ext || '';
  }

  /**
   * 解析 STC_配課表.csv 文字內容
   */
  function parseSTCCsv(csvText) {
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error('CSV 內容為空或格式不正確');

    const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
    const idxWeek = headers.indexOf('週次');
    const idxPeriod = headers.indexOf('節次');
    const idxGrade = headers.indexOf('年級');
    const idxClass = headers.indexOf('班級');
    const idxTeacher = headers.indexOf('教師姓名');
    const idxSubject = headers.indexOf('校訂課程名稱');

    if ([idxWeek, idxPeriod, idxGrade, idxClass, idxTeacher].some(i => i === -1)) {
      throw new Error('找不到必要欄位（需包含：週次、節次、年級、班級、教師姓名）');
    }

    const schedule = {};
    const classCounts = { 7: 0, 8: 0, 9: 0 };
    const teacherSet = new Set();
    let count = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 5) continue;

      const week = cols[idxWeek];
      const period = PERIOD_MAP[cols[idxPeriod]] || parseInt(cols[idxPeriod], 10);
      const grade = GRADE_MAP[cols[idxGrade]] || parseInt(cols[idxGrade], 10);
      const classMatch = cols[idxClass].match(/\d+/);
      const teacher = cols[idxTeacher];
      const subject = idxSubject !== -1 ? (cols[idxSubject] || '') : '';

      if (!week || !period || !grade || !classMatch || !teacher) continue;
      const cNum = parseInt(classMatch[0], 10);
      const classCode = `${grade}${String(cNum).padStart(2, '0')}`;

      if (!schedule[week]) schedule[week] = {};
      if (!schedule[week][period]) schedule[week][period] = {};
      schedule[week][period][classCode] = { t: teacher, s: subject };

      if (cNum > (classCounts[grade] || 0)) classCounts[grade] = cNum;
      teacherSet.add(teacher);
      count++;
    }

    return {
      schedule,
      classCounts,
      teachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'zh-Hant')),
      rowCount: count
    };
  }

  /**
   * 解析 分機.csv 文字內容（欄位：處室/大樓、分機、姓名）
   */
  function parseExtensionsCsv(csvText) {
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error('分機 CSV 內容為空或格式不正確');

    const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
    const idxLoc = headers.findIndex(h => h.includes('處室') || h.includes('大樓') || h.includes('辦公室') || h.includes('地點'));
    const idxExt = headers.findIndex(h => h.includes('分機'));
    const idxName = headers.findIndex(h => h.includes('姓名'));

    if (idxLoc === -1 || idxExt === -1 || idxName === -1) {
      throw new Error('找不到必要欄位（需包含：處室/大樓、分機、姓名）');
    }

    const extensions = {};
    let count = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 3) continue;
      const loc = cols[idxLoc] || '';
      const ext = cols[idxExt] || '';
      const name = cols[idxName] || '';
      if (!name) continue;
      // Firebase key 不可含 . # $ [ ] /
      const safeName = name.replace(/[.#$\[\]\/]/g, '');
      if (!safeName) continue;
      extensions[safeName] = { loc, ext };
      count++;
    }

    return { extensions, count };
  }

  return {
    DEFAULT_ADVANCE_MINUTES,
    BELL_SCHEDULE,
    DAYS,
    DEFAULT_CLASS_COUNTS,
    normalizeAdvanceMinutes,
    getSwitchTimeStr,
    isFirebaseConfigured,
    initFirebase,
    getTodayDateStr,
    getDayNameFromDate,
    getCurrentTimeStr,
    getAutoPeriod,
    formatShift,
    getAllClassCodes,
    isValidClassCode,
    resolveInvigilator,
    getEffectivePeriodRule,
    getExtensionLabel,
    parseSTCCsv,
    parseExtensionsCsv
  };
})();
