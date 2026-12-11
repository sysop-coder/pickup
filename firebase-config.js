/**
 * 臺中市立豐東國民中學 — 定期考領卷防呆與試場記錄表整合系統 (v10)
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
  const DEFAULT_ADVANCE_MINUTES = 35;

  // 兩套預設作息時間表（定期考作息含預備時間；一般上課作息無預備時間）
  const DEFAULT_SCHEDULES = {
    exam: [
      { period: 1, label: '第一節', prepStart: '08:00', prepEnd: '08:05', examStart: '08:05', examEnd: '08:50' },
      { period: 2, label: '第二節', prepStart: '09:00', prepEnd: '09:05', examStart: '09:05', examEnd: '09:50' },
      { period: 3, label: '第三節', prepStart: '10:00', prepEnd: '10:05', examStart: '10:05', examEnd: '10:50' },
      { period: 4, label: '第四節', prepStart: '11:00', prepEnd: '11:05', examStart: '11:05', examEnd: '11:50' },
      { period: 5, label: '第五節', prepStart: '13:05', prepEnd: '13:10', examStart: '13:10', examEnd: '13:55' },
      { period: 6, label: '第六節', prepStart: '14:05', prepEnd: '14:10', examStart: '14:10', examEnd: '14:55' },
      { period: 7, label: '第七節', prepStart: '15:05', prepEnd: '15:10', examStart: '15:10', examEnd: '15:55' }
    ],
    regular: [
      { period: 1, label: '第一節', prepStart: '08:20', prepEnd: '08:20', examStart: '08:20', examEnd: '09:05' },
      { period: 2, label: '第二節', prepStart: '09:15', prepEnd: '09:15', examStart: '09:15', examEnd: '10:00' },
      { period: 3, label: '第三節', prepStart: '10:10', prepEnd: '10:10', examStart: '10:10', examEnd: '10:55' },
      { period: 4, label: '第四節', prepStart: '11:05', prepEnd: '11:05', examStart: '11:05', examEnd: '11:50' },
      { period: 5, label: '第五節', prepStart: '13:15', prepEnd: '13:15', examStart: '13:15', examEnd: '14:00' },
      { period: 6, label: '第六節', prepStart: '14:10', prepEnd: '14:10', examStart: '14:10', examEnd: '14:55' },
      { period: 7, label: '第七節', prepStart: '15:10', prepEnd: '15:10', examStart: '15:10', examEnd: '15:55' }
    ]
  };

  // 向後相容常數
  const BELL_SCHEDULE = DEFAULT_SCHEDULES.regular;

  const DEFAULT_EXAM_META = {
    headerTitle: '115學年度第1學期試場記錄表',
    headerSubtitle: '(第2次定期考)',
    categories: [
      { name: '定期評量', scheduleType: 'exam' },
      { name: '學藝競試', scheduleType: 'regular' },
      { name: '暑期輔導', scheduleType: 'regular' }
    ],
    subjects: [
      '國文', '英語', '英語聽力', '數學', '自然',
      '社會', '地理', '歷史', '公民', '健教', '寫作'
    ]
  };

  const DAYS = ['週一', '週二', '週三', '週四', '週五'];
  const PERIOD_MAP = {
    '第一節': 1, '第二節': 2, '第三節': 3, '第四節': 4,
    '第五節': 5, '第六節': 6, '第七節': 7
  };
  const GRADE_MAP = { '七年級': 7, '八年級': 8, '九年級': 9 };
  const GRADE_ZH = { 7: '七年', 8: '八年', 9: '九年' };
  const DEFAULT_CLASS_COUNTS = { 7: 22, 8: 24, 9: 28 };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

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
    const parts = String(dateStr || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return '週一';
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

  /**
   * 合併預設與自訂的 examMeta
   */
  function getMergedExamMeta(rawMeta) {
    const m = rawMeta || {};
    const categories = Array.isArray(m.categories) && m.categories.length
      ? m.categories.map(c => ({
          name: String(c.name || '').trim(),
          scheduleType: c.scheduleType === 'regular' ? 'regular' : 'exam'
        })).filter(c => c.name)
      : clone(DEFAULT_EXAM_META.categories);

    const subjects = Array.isArray(m.subjects) && m.subjects.length
      ? m.subjects.map(s => String(s || '').trim()).filter(Boolean)
      : clone(DEFAULT_EXAM_META.subjects);

    const bellSchedules = {
      exam: normalizeScheduleList(m.bellSchedules && m.bellSchedules.exam, DEFAULT_SCHEDULES.exam),
      regular: normalizeScheduleList(m.bellSchedules && m.bellSchedules.regular, DEFAULT_SCHEDULES.regular)
    };

    return {
      headerTitle: (m.headerTitle || DEFAULT_EXAM_META.headerTitle).trim(),
      headerSubtitle: (m.headerSubtitle !== undefined ? m.headerSubtitle : DEFAULT_EXAM_META.headerSubtitle).trim(),
      categories,
      subjects,
      bellSchedules
    };
  }

  function normalizeScheduleList(list, fallback) {
    const base = clone(fallback);
    if (!Array.isArray(list) || !list.length) return base;
    return base.map((def, idx) => {
      const item = list.find(x => Number(x && x.period) === def.period) || list[idx] || {};
      const examStart = isValidHHMM(item.examStart) ? item.examStart : def.examStart;
      const examEnd = isValidHHMM(item.examEnd) ? item.examEnd : def.examEnd;
      const prepStart = isValidHHMM(item.prepStart) ? item.prepStart : (def.prepStart || examStart);
      const prepEnd = isValidHHMM(item.prepEnd) ? item.prepEnd : (def.prepEnd || examStart);
      return {
        period: def.period,
        label: def.label,
        prepStart,
        prepEnd,
        examStart,
        examEnd
      };
    });
  }

  function isValidHHMM(s) {
    return typeof s === 'string' && /^\d{2}:\d{2}$/.test(s.trim());
  }

  function formatSlotTimeRange(slot) {
    if (!slot) return '';
    return `${slot.examStart}～${slot.examEnd}`;
  }

  /**
   * 取得指定日期應套用的作息類別 ('exam' | 'regular') 與作息表
   */
  function getScheduleForDate(dateStr, dayPlans, rawExamMeta) {
    const meta = getMergedExamMeta(rawExamMeta);
    const plan = dayPlans && dayPlans[dateStr];
    let scheduleType = 'regular';
    let categoryName = '';

    if (plan) {
      categoryName = plan.category || '';
      if (categoryName) {
        const found = meta.categories.find(c => c.name === categoryName);
        if (found) {
          scheduleType = found.scheduleType;
        } else if (plan.scheduleType === 'exam' || plan.scheduleType === 'regular') {
          scheduleType = plan.scheduleType;
        }
      } else if (plan.scheduleType === 'exam' || plan.scheduleType === 'regular') {
        scheduleType = plan.scheduleType;
      } else if (plan.periods) {
        scheduleType = 'exam';
      }
    }

    const baseList = meta.bellSchedules[scheduleType] || DEFAULT_SCHEDULES.regular;
    // 若該日期有單日客製化時間，套用之
    const customTimes = plan && plan.customTimes;
    const schedule = baseList.map(slot => {
      const ov = customTimes && (customTimes[String(slot.period)] || customTimes[slot.period]);
      if (!ov) return Object.assign({}, slot);
      return Object.assign({}, slot, {
        prepStart: isValidHHMM(ov.prepStart) ? ov.prepStart : slot.prepStart,
        prepEnd: isValidHHMM(ov.prepEnd) ? ov.prepEnd : slot.prepEnd,
        examStart: isValidHHMM(ov.examStart) ? ov.examStart : slot.examStart,
        examEnd: isValidHHMM(ov.examEnd) ? ov.examEnd : slot.examEnd
      });
    });

    return {
      scheduleType,
      scheduleLabel: scheduleType === 'exam' ? '定期考作息' : '一般上課作息',
      categoryName,
      schedule
    };
  }

  /**
   * 計算該節自動切換領卷的時間點（定期考由預備時間 prepStart 往前扣，一般作息由 examStart 往前扣）
   */
  function getSwitchTimeStr(slot, advanceMinutes = DEFAULT_ADVANCE_MINUTES) {
    const adv = normalizeAdvanceMinutes(advanceMinutes);
    const baseTime = (slot && (slot.prepStart || slot.examStart)) || '08:00';
    const [h, m] = baseTime.split(':').map(Number);
    const total = Math.max(0, h * 60 + m - adv);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function getAutoPeriod(d = new Date(), advanceMinutes = DEFAULT_ADVANCE_MINUTES, scheduleList = null) {
    const adv = normalizeAdvanceMinutes(advanceMinutes);
    const slots = (Array.isArray(scheduleList) && scheduleList.length) ? scheduleList : DEFAULT_SCHEDULES.regular;
    const curMin = d.getHours() * 60 + d.getMinutes();
    let active = 1;
    for (const slot of slots) {
      const baseTime = slot.prepStart || slot.examStart;
      const [h, m] = baseTime.split(':').map(Number);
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

  function formatClassTitle(code) {
    const s = String(code || '').trim();
    if (!/^[789]\d{2}$/.test(s)) return s;
    const g = Number(s[0]);
    const num = s.slice(1);
    return `${GRADE_ZH[g] || g + '年'} ${num} 班`;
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
   * 取得當前生效的節次規則（位移量 + 考試年級 + 各年級考試科目 + 類別）
   * 優先順序：即時手動微調(liveOverride) > 考程表設定(dayPlans[dateStr]) > 預設(+1, 全年級)
   */
  function getEffectivePeriodRule({ dateStr, period, liveOverride, dayPlans, examMeta }) {
    const schedInfo = getScheduleForDate(dateStr, dayPlans, examMeta);
    const dayPlan = dayPlans && dayPlans[dateStr];

    let shift = 1;
    let examGrades = { 7: true, 8: true, 9: true };
    let subjects = { 7: '', 8: '', 9: '' };
    let source = 'default';

    if (dayPlan) {
      source = 'plan';
      if (dayPlan.shift !== undefined) shift = Number(dayPlan.shift);

      if (dayPlan.periods) {
        const pObj = dayPlan.periods[String(period)] || dayPlan.periods[period] || {};
        const s7 = String(pObj['7'] || pObj[7] || '').trim();
        const s8 = String(pObj['8'] || pObj[8] || '').trim();
        const s9 = String(pObj['9'] || pObj[9] || '').trim();
        subjects = { 7: s7, 8: s8, 9: s9 };
        examGrades = { 7: !!s7, 8: !!s8, 9: !!s9 };
      } else if (dayPlan.examGrades !== undefined) {
        examGrades = Object.assign({ 7: true, 8: true, 9: true }, dayPlan.examGrades);
      } else {
        const pPlan = dayPlan[String(period)] || dayPlan[period];
        if (pPlan) {
          if (pPlan.shift !== undefined) shift = Number(pPlan.shift);
          if (pPlan.examGrades) examGrades = Object.assign({ 7: true, 8: true, 9: true }, pPlan.examGrades);
        }
      }
    }

    if (liveOverride && liveOverride.date === dateStr && Number(liveOverride.period) === Number(period)) {
      if (liveOverride.shift !== undefined) shift = Number(liveOverride.shift);
      if (liveOverride.examGrades) examGrades = Object.assign({}, examGrades, liveOverride.examGrades);
      source = 'live';
    }

    return {
      shift,
      examGrades,
      subjects,
      category: schedInfo.categoryName || (dayPlan && dayPlan.category) || '',
      scheduleType: schedInfo.scheduleType,
      scheduleLabel: schedInfo.scheduleLabel,
      schedule: schedInfo.schedule,
      source
    };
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
      const safeName = name.replace(/[.#$\[\]\/]/g, '');
      if (!safeName) continue;
      extensions[safeName] = { loc, ext };
      count++;
    }

    return { extensions, count };
  }

  /**
   * 從 SheetJS 解析出的學生資料列統計各班在籍人數（純本機統計，不保留個資）
   * 支援欄位：年級、班級、姓名、（選填）就學狀態
   */
  function parseStudentCountsFromJson(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      throw new Error('檔案中找不到學生資料列');
    }
    const studentCounts = {};
    let totalStudents = 0;

    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const rawGrade = row['年級'] ?? row['年段'];
      const rawClass = row['班級'] ?? row['班別'];
      const rawName = row['姓名'] ?? row['學生姓名'];
      const rawStatus = row['就學狀態'];

      const nameStr = String(rawName || '').trim();
      if (!nameStr) continue;
      if (rawStatus !== undefined && rawStatus !== null && String(rawStatus).trim() !== '') {
        const st = String(rawStatus).trim();
        if (st.includes('轉出') || st.includes('休學') || st.includes('退學')) continue;
      }

      let g = GRADE_MAP[String(rawGrade || '').trim()] || parseInt(String(rawGrade || '').replace(/\D/g, ''), 10);
      let c = parseInt(String(rawClass || '').replace(/\D/g, ''), 10);
      if (![7, 8, 9].includes(g) || !Number.isFinite(c) || c < 1 || c > 99) continue;

      const code = `${g}${String(c).padStart(2, '0')}`;
      studentCounts[code] = (studentCounts[code] || 0) + 1;
      totalStudents++;
    }

    const classCount = Object.keys(studentCounts).length;
    if (!classCount) {
      throw new Error('無法辨識班級人數，請確認檔案包含「年級」、「班級」、「姓名」欄位');
    }

    return { studentCounts, totalStudents, classCount };
  }

  return {
    DEFAULT_ADVANCE_MINUTES,
    DEFAULT_SCHEDULES,
    DEFAULT_EXAM_META,
    BELL_SCHEDULE,
    DAYS,
    DEFAULT_CLASS_COUNTS,
    isFirebaseConfigured,
    initFirebase,
    getTodayDateStr,
    getDayNameFromDate,
    getCurrentTimeStr,
    normalizeAdvanceMinutes,
    getMergedExamMeta,
    formatSlotTimeRange,
    getScheduleForDate,
    getSwitchTimeStr,
    getAutoPeriod,
    formatShift,
    formatClassTitle,
    getAllClassCodes,
    isValidClassCode,
    resolveInvigilator,
    getEffectivePeriodRule,
    getExtensionLabel,
    parseSTCCsv,
    parseExtensionsCsv,
    parseStudentCountsFromJson
  };
})();
