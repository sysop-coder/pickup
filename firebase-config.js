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

  const REGULAR_EXAM_SUBTITLES = ['(第1次定期考)', '(第2次定期考)', '(第3次定期考)'];

  const LEAVE_TYPES = ['公假排代', '病假', '事假', '喪假', '產假／陪產假', '休假', '自理／其他'];

  const DEFAULT_EXAM_META = {
    headerTitle: '115學年度第1學期試場記錄表',
    categories: [
      { name: '定期評量', scheduleType: 'exam', subtitle: '' },
      { name: '學藝競試', scheduleType: 'regular', subtitle: '(週考)' },
      { name: '暑期輔導', scheduleType: 'regular', subtitle: '(暑期輔導測驗)' }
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
    const defaultSubMap = {};
    DEFAULT_EXAM_META.categories.forEach(dc => { defaultSubMap[dc.name] = dc.subtitle; });

    const categories = Array.isArray(m.categories) && m.categories.length
      ? m.categories.map(c => {
          const name = String(c.name || '').trim();
          const hasSub = c.subtitle !== undefined && c.subtitle !== null;
          const subtitle = hasSub
            ? String(c.subtitle).trim()
            : (defaultSubMap[name] !== undefined ? defaultSubMap[name] : '');
          return {
            name,
            scheduleType: c.scheduleType === 'regular' ? 'regular' : 'exam',
            subtitle
          };
        }).filter(c => c.name)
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
      categories,
      subjects,
      bellSchedules
    };
  }

  /**
   * 依「考試類別」取得其綁定的副標題
   */
  function getCategorySubtitle(categoryName, rawExamMeta) {
    const meta = getMergedExamMeta(rawExamMeta);
    const target = String(categoryName || '').trim();
    if (!target) return '';
    const found = meta.categories.find(c => c.name === target);
    return found ? String(found.subtitle || '').trim() : '';
  }

  /**
   * 依「日期」智慧判讀該日考程的考試類別與專屬副標題
   * 優先順序：① 單日考程表已存副標題 (dayPlans[dateStr].subtitle) > ② 雲端類別綁定副標題 (examMeta.categories)
   */
  function getDayPlanSubtitle(dateStr, dayPlans, rawExamMeta) {
    const meta = getMergedExamMeta(rawExamMeta);
    const plan = dateStr && dayPlans ? dayPlans[dateStr] : null;
    const hasPlan = !!plan;
    const category = (plan && plan.category)
      ? String(plan.category).trim()
      : (meta.categories[0] ? meta.categories[0].name : '定期評量');
    const daySub = (plan && plan.subtitle !== undefined && plan.subtitle !== null)
      ? String(plan.subtitle).trim()
      : '';
    if (daySub) {
      return { hasPlan, category, subtitle: daySub, source: 'dayPlan' };
    }
    const catSub = getCategorySubtitle(category, meta);
    if (catSub) {
      return { hasPlan, category, subtitle: catSub, source: 'category' };
    }
    return { hasPlan, category, subtitle: '', source: 'none' };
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
   * 取得指定節次中某位老師的雙師互調對象（若無回傳 null）
   */
  function getSwapPartner(teacherName, period, substitutes) {
    if (!teacherName || !substitutes || !substitutes.swaps) return null;
    const pSwaps = substitutes.swaps[String(period)] || substitutes.swaps[period] || {};
    for (const key of Object.keys(pSwaps)) {
      const s = pSwaps[key];
      if (!s) continue;
      if (s.t1 === teacherName && s.t2) return { partner: s.t2, note: s.note || '', key };
      if (s.t2 === teacherName && s.t1) return { partner: s.t1, note: s.note || '', key };
    }
    return null;
  }

  /**
   * 取得指定節次的代課假別／備註
   */
  function getSubNoteText(teacherName, period, substitutes) {
    if (!teacherName || !substitutes || !substitutes.notes) return '';
    const pNotes = substitutes.notes[String(period)] || substitutes.notes[period] || {};
    const allNotes = substitutes.notes['ALL'] || {};
    if (pNotes[teacherName] !== undefined) return String(pNotes[teacherName] || '');
    if (allNotes[teacherName] !== undefined) return String(allNotes[teacherName] || '');
    return '';
  }

  /**
   * 根據目標考卷袋班級、位移規則與請假代課／互調表，計算實際監考老師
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

    // 1. 優先檢查「雙師互調監考 (swaps)」
    const swapInfo = getSwapPartner(origTeacher, period, substitutes);
    if (swapInfo && swapInfo.partner) {
      return {
        targetClass: code,
        grade,
        origClass,
        origTeacher,
        subject,
        invigilator: swapInfo.partner,
        isSub: true,
        isSwap: true,
        leaveNote: swapInfo.note || '互調監考',
        subNote: `原 ${origClass} ${subject}（與 ${origTeacher} 互調監考）`
      };
    }

    // 2. 檢查「依請假老師自動換算」代課
    const subByTeacherPeriod = substitutes && substitutes.byTeacher &&
      (substitutes.byTeacher[String(period)] || substitutes.byTeacher[period]);
    const subByTeacherAll = substitutes && substitutes.byTeacher && substitutes.byTeacher['ALL'];

    const replacedBy = (subByTeacherPeriod && subByTeacherPeriod[origTeacher]) ||
                       (subByTeacherAll && subByTeacherAll[origTeacher]);

    if (replacedBy) {
      const leaveNote = getSubNoteText(origTeacher, period, substitutes);
      return {
        targetClass: code,
        grade,
        origClass,
        origTeacher,
        subject,
        invigilator: replacedBy,
        isSub: true,
        isSwap: false,
        leaveNote,
        subNote: `原 ${origClass} ${subject}（${origTeacher} 請假${leaveNote ? '・' + leaveNote : ''}）`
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
      isSwap: false,
      leaveNote: '',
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
   * 拆分 iSpace 教師的職稱與科目（與 campus-api.js 邏輯一致）
   */
  function splitCampusTitleSubject(dept, homeroomClass) {
    const hr = String(homeroomClass || '').trim();
    const d = String(dept || '').trim();
    if (hr) {
      if (d && d !== hr && d !== '導師') {
        if (/(主任|組長|幹事|秘書|護理師|佐理員|守衛|協行|輔導老師|導師)/.test(d)) {
          return { title: d, subject: '' };
        }
        return { title: '導師', subject: d };
      }
      return { title: '導師', subject: '' };
    }
    if (!d) return { title: '', subject: '' };
    if (/(主任|組長|幹事|秘書|護理師|佐理員|守衛|協行|輔導老師|導師)/.test(d)) {
      return { title: d, subject: '' };
    }
    return { title: '', subject: d };
  }

  /**
   * 解析 iSpace public_campus 快照為定期考領卷系統格式（純讀取安全欄位，完全捨棄 extraInfo / 教室 IP）
   * options:
   *   - nameModes: { [scheduleName]: 'office' | 'schedule' | 'none' }
   *   - defaultVariantMode: 'office' | 'schedule' | 'none' (預設 'office'：以教師總表為主)
   */
  function parseCampusSnapshot(campusData, options) {
    if (!campusData || typeof campusData !== 'object') {
      throw new Error('無效的 iSpace 資料格式');
    }
    const opts = options || {};
    const defaultVariantMode = opts.defaultVariantMode || 'office';
    const nameModes = (opts.nameModes && typeof opts.nameModes === 'object') ? opts.nameModes : {};
    const placeholderNames = ['無座位', '電腦桌', '預', ''];
    const safeKey = s => String(s || '').trim().replace(/[.#$\[\]\/]/g, '');

    // Helper: Firebase REST 可能會把含空洞的陣列轉成物件，同時相容陣列與物件
    const getIndexedEntries = (container, allowedKeys) => {
      const out = [];
      if (!container || typeof container !== 'object') return out;
      allowedKeys.forEach(k => {
        const val = Array.isArray(container) ? container[k] : (container[k] !== undefined ? container[k] : container[String(k)]);
        if (val !== undefined && val !== null) out.push([k, val]);
      });
      return out;
    };

    const toArray = val => {
      if (Array.isArray(val)) return val.filter(x => x !== null && x !== undefined);
      if (val && typeof val === 'object') return Object.values(val).filter(x => x !== null && x !== undefined);
      return [];
    };

    const getOrderedKeys = (obj, prefOrder) => {
      const keys = Object.keys(obj || {});
      const pref = toArray(prefOrder).map(String);
      if (!pref.length) return keys;
      const ordered = pref.filter(k => keys.includes(k));
      keys.forEach(k => { if (!ordered.includes(k)) ordered.push(k); });
      return ordered;
    };

    // 1. 解析 office（教師與行政處室分機，僅取安全欄位，不讀 extraInfo）
    const officeObj = (campusData.office && typeof campusData.office === 'object') ? campusData.office : {};
    const officeOrder = getOrderedKeys(officeObj, campusData.officeOrder);
    const officeMap = {};
    const duplicateOfficeNames = [];
    let ignoredOfficeCount = 0;

    officeOrder.forEach(offName => {
      const loc = String(offName || '').trim();
      toArray(officeObj[offName]).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const rawName = String(item.name || '').trim();
        if (placeholderNames.includes(rawName)) {
          ignoredOfficeCount++;
          return;
        }
        const cleanName = safeKey(rawName);
        if (!cleanName) {
          ignoredOfficeCount++;
          return;
        }
        const ext = String(item.ext || '').trim();
        const homeroomClass = String(item.homeroomClass || '').trim();
        const ts = (item.title !== undefined || item.subject !== undefined)
          ? { title: String(item.title || '').trim(), subject: String(item.subject || '').trim() }
          : splitCampusTitleSubject(item.dept, homeroomClass);

        if (officeMap[cleanName]) {
          duplicateOfficeNames.push({ name: cleanName, offices: [officeMap[cleanName].loc, loc] });
          return;
        }
        officeMap[cleanName] = {
          loc,
          ext,
          title: ts.title,
          subject: ts.subject,
          homeroomClass
        };
      });
    });

    // 2. 解析 classroom（僅篩選 3 碼一般班級，完全忽略 extraInfo / IP）
    const clsObj = (campusData.classroom && typeof campusData.classroom === 'object') ? campusData.classroom : {};
    const clsOrder = getOrderedKeys(clsObj, campusData.classroomOrder);
    const rawClasses = {};
    const duplicateClasses = [];
    let specialRoomsCount = 0;
    let emptyRoomSlotsCount = 0;

    clsOrder.forEach(bld => {
      toArray(clsObj[bld]).forEach(r => {
        if (!r || typeof r !== 'object') return;
        const cname = String(r.className || '').trim();
        if (!cname) {
          emptyRoomSlotsCount++;
          return;
        }
        if (!/^[789]\d{2}$/.test(cname)) {
          specialRoomsCount++;
          return;
        }
        if (rawClasses[cname]) {
          duplicateClasses.push(cname);
        }
        rawClasses[cname] = {
          classCode: cname,
          building: String(bld || '').trim(),
          homeroomTeacher: safeKey(r.teacher || ''),
          ext: String(r.ext || '').trim(),
          fullSchedule: r.fullSchedule || null
        };
      });
    });

    const classCodes = Object.keys(rawClasses).sort();
    if (!classCodes.length) {
      throw new Error('iSpace classroom 節點中找不到任何 7/8/9 年級三碼班級資料');
    }

    // 初步解析全班課表儲存格 "科目 (教師)"
    const rawSlots = []; // { classCode, dayNum, dayName, period, subject, teacher }
    const rawTeacherSlots = {}; // teacher -> array of { classCode, dayName, period, subject }
    const missingCells = [];
    const unparsedCells = [];
    const classCounts = { 7: 0, 8: 0, 9: 0 };

    classCodes.forEach(code => {
      const g = Number(code[0]);
      const cNum = Number(code.slice(1));
      if (cNum > (classCounts[g] || 0)) classCounts[g] = cNum;

      const fs = rawClasses[code].fullSchedule;
      for (let d = 1; d <= 5; d++) {
        const dayName = DAYS[d - 1];
        const dayVal = fs && (Array.isArray(fs) ? fs[d] : (fs[d] !== undefined ? fs[d] : fs[String(d)]));
        for (let p = 1; p <= 7; p++) {
          const rawCell = dayVal && (Array.isArray(dayVal) ? dayVal[p] : (dayVal[p] !== undefined ? dayVal[p] : dayVal[String(p)]));
          const text = String(rawCell || '').trim();
          if (!text) {
            missingCells.push({ classCode: code, day: dayName, period: p });
            continue;
          }
          const m = text.match(/^(.+?)\s*[(\uff08]([^()\uff08\uff09]+)[)\uff09]\s*$/);
          if (!m) {
            unparsedCells.push({ classCode: code, day: dayName, period: p, raw: text });
            continue;
          }
          const subject = m[1].trim();
          const teacher = safeKey(m[2]);
          if (!teacher) {
            unparsedCells.push({ classCode: code, day: dayName, period: p, raw: text });
            continue;
          }
          rawSlots.push({ classCode: code, dayNum: d, dayName, period: p, subject, teacher });
          if (!rawTeacherSlots[teacher]) rawTeacherSlots[teacher] = [];
          rawTeacherSlots[teacher].push({ classCode: code, dayName, period: p, subject });
        }
      }
    });

    // 3. 自動偵測異體字／姓名不一致候選（如課表「王琇婷」↔ 教師總表與923導師「王綉婷」）
    const variantCandidates = [];
    const officeNames = Object.keys(officeMap);
    const missingFromOfficeRaw = Object.keys(rawTeacherSlots).filter(t => !officeMap[t]).sort((a, b) => a.localeCompare(b, 'zh-Hant'));

    const hammingDiff = (a, b) => {
      if (a.length !== b.length) return 999;
      let diff = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
      return diff;
    };

    missingFromOfficeRaw.forEach(sName => {
      const slots = rawTeacherSlots[sName] || [];
      const classSet = Array.from(new Set(slots.map(x => x.classCode))).sort();
      let matchedOffice = '';
      let reason = '';
      let homeroomHint = '';

      // 優先比對：該老師有任教的班級，其導師欄位在 office 且本身未出現在一般班課表中，且同姓同長度
      for (const cc of classSet) {
        const hrT = rawClasses[cc] && rawClasses[cc].homeroomTeacher;
        if (hrT && hrT !== sName && officeMap[hrT] && !rawTeacherSlots[hrT] && hrT.length === sName.length && hrT[0] === sName[0]) {
          matchedOffice = hrT;
          reason = 'homeroom';
          homeroomHint = cc;
          break;
        }
      }

      // 次優先：同長度且僅差 1 字（異體字／筆誤），優先比對不在課表中的 office 人員
      if (!matchedOffice && sName.length >= 2) {
        const exact1 = officeNames.filter(o => !rawTeacherSlots[o] && hammingDiff(sName, o) === 1);
        if (exact1.length === 1) {
          matchedOffice = exact1[0];
          reason = 'similar';
          homeroomHint = officeMap[matchedOffice].homeroomClass || '';
        }
      }

      if (matchedOffice) {
        const oInfo = officeMap[matchedOffice];
        const mode = nameModes[sName] || defaultVariantMode;
        variantCandidates.push({
          scheduleName: sName,
          officeName: matchedOffice,
          reason,
          homeroomClass: homeroomHint || oInfo.homeroomClass || '',
          slotCount: slots.length,
          sampleClasses: classSet,
          officeLoc: oInfo.loc,
          officeExt: oInfo.ext,
          mode
        });
      }
    });

    // 4. 依使用者選擇套用異體字對齊（預設 'office'：以教師總表為主）
    const scheduleRenameMap = {}; // scheduleName -> officeName
    const extensions = {};
    const appliedMappings = [];

    // 先寫入全部有效 office 人員分機（210 筆）
    officeNames.forEach(nm => {
      const o = officeMap[nm];
      extensions[nm] = {
        loc: o.loc,
        ext: o.ext,
        title: o.title || '',
        subject: o.subject || '',
        homeroomClass: o.homeroomClass || ''
      };
    });

    variantCandidates.forEach(cand => {
      if (cand.mode === 'office') {
        scheduleRenameMap[cand.scheduleName] = cand.officeName;
        appliedMappings.push({
          from: cand.scheduleName,
          to: cand.officeName,
          mode: 'office',
          slotCount: cand.slotCount
        });
      } else if (cand.mode === 'schedule') {
        const o = officeMap[cand.officeName];
        if (o) {
          extensions[cand.scheduleName] = {
            loc: o.loc,
            ext: o.ext,
            title: o.title || '',
            subject: o.subject || '',
            homeroomClass: o.homeroomClass || ''
          };
        }
        appliedMappings.push({
          from: cand.officeName,
          to: cand.scheduleName,
          mode: 'schedule',
          slotCount: cand.slotCount
        });
      }
    });

    // 5. 組裝最終 schedule、teachers（預設僅一般班有課表教師）與衝堂檢測
    const schedule = {};
    const teacherSet = new Set();
    const slotByTeacherDP = {};
    const doubleBooked = [];

    rawSlots.forEach(s => {
      const finalTeacher = scheduleRenameMap[s.teacher] || s.teacher;
      if (!schedule[s.dayName]) schedule[s.dayName] = {};
      if (!schedule[s.dayName][s.period]) schedule[s.dayName][s.period] = {};
      schedule[s.dayName][s.period][s.classCode] = { t: finalTeacher, s: s.subject };
      teacherSet.add(finalTeacher);

      const dpKey = `${finalTeacher}|${s.dayName}|${s.period}`;
      if (!slotByTeacherDP[dpKey]) slotByTeacherDP[dpKey] = [];
      slotByTeacherDP[dpKey].push(s.classCode);
    });

    Object.keys(slotByTeacherDP).forEach(k => {
      const classes = slotByTeacherDP[k];
      if (classes.length > 1) {
        const [teacher, day, period] = k.split('|');
        doubleBooked.push({ teacher, day, period: Number(period), classes });
      }
    });

    const teachers = Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'zh-Hant'));

    // 最終缺分機教師清單（在課表中但 extensions 無資料或無分機號碼）
    const missingExtTeachers = teachers.filter(t => !extensions[t] || !String(extensions[t].ext || '').trim());

    // 未出現在一般班課表中的 office 人員（分機照收，但不放入 teachers 選單）
    const aliasedOfficeNames = new Set(
      variantCandidates.filter(c => c.mode === 'schedule').map(c => c.officeName)
    );
    const nonScheduledOffice = officeNames
      .filter(nm => !teacherSet.has(nm) && !aliasedOfficeNames.has(nm))
      .map(nm => ({
        name: nm,
        loc: officeMap[nm].loc,
        ext: officeMap[nm].ext,
        role: [officeMap[nm].title, officeMap[nm].subject].filter(Boolean).join(' / ') || ''
      }));

    return {
      sourceUpdatedAt: String(campusData.updatedAt || ''),
      schedule,
      classCounts,
      teachers,
      extensions,
      rowCount: rawSlots.length,
      stats: {
        classCount: classCodes.length,
        expectedSlots: classCodes.length * 35,
        parsedSlots: rawSlots.length,
        teacherCount: teachers.length,
        extensionCount: Object.keys(extensions).length,
        officeRawValidCount: officeNames.length,
        ignoredOfficeCount,
        specialRoomsCount,
        emptyRoomSlotsCount
      },
      anomalies: {
        missingCells,
        unparsedCells,
        doubleBooked,
        duplicateClasses,
        duplicateOfficeNames,
        variantCandidates,
        appliedMappings,
        missingExtTeachers,
        nonScheduledOffice
      }
    };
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


  /**
   * 取得指定日期在原班課表下，該老師某節的實際責任班級名稱
   * （若該年級有考試則套用位移；若無考試則於原班看自習，依然算有課）
   */
  function getDutyLabelForOrigClass(origClass, grade, shift, classCounts, hasExam) {
    const N = Number((classCounts && (classCounts[grade] || classCounts[String(grade)])) || 22);
    if (!hasExam) {
      return `${origClass} 班（原班自習）`;
    }
    const origNum = Number(String(origClass).slice(1));
    const targetNum = (((origNum - 1 + (Number(shift) || 0)) % N) + N) % N + 1;
    const targetClass = `${grade}${String(targetNum).padStart(2, '0')}`;
    return `${targetClass} 班`;
  }

  /**
   * 檢查新增代課是否造成同節衝堂（包含無考科年級原班自習看班、連環請假、全天被單節覆寫）
   */
  function checkSubstituteConflicts({
    dateStr,
    period,
    origTeacher,
    newTeacher,
    schedule,
    classCounts,
    dayPlans,
    substitutes,
    examMeta
  }) {
    const origT = String(origTeacher || '').trim();
    const newT = String(newTeacher || '').trim();
    if (!dateStr || !origT || !newT) {
      return { hasConflict: false, conflicts: [], affectedPeriods: [], origHasClassPeriods: [], overriddenPeriods: [] };
    }

    const day = getDayNameFromDate(dateStr);
    const daySched = (schedule && schedule[day]) || {};
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const byTeacher = (substitutes && substitutes.byTeacher) || {};
    const periodsToCheck = period === 'ALL' ? [1, 2, 3, 4, 5, 6, 7] : [Number(period)];
    const conflicts = [];
    const affectedPeriods = [];
    const origHasClassPeriods = [];
    const overriddenPeriods = [];

    if (origT === newT) {
      conflicts.push({
        period: period === 'ALL' ? 'ALL' : Number(period),
        reason: `請假老師與代監考老師不可為同一人（${origT}）。`
      });
      return { hasConflict: true, conflicts, affectedPeriods, origHasClassPeriods, overriddenPeriods };
    }

    periodsToCheck.forEach(p => {
      const pSched = daySched[String(p)] || daySched[p] || {};
      const rule = getEffectivePeriodRule({ dateStr, period: p, liveOverride: null, dayPlans, examMeta });
      const subMapP = byTeacher[String(p)] || byTeacher[p] || {};
      const subMapAll = byTeacher['ALL'] || {};
      // 單節代課優先覆寫全天代課，算出本節每位請假老師「真正生效的唯一代課人」
      const effSubMap = Object.assign({}, subMapAll, subMapP);

      // 0a. 檢查是否已設定雙師互調（若 origT 或 newT 已於該節互調，須先刪除互調再排代）
      const origSwap = getSwapPartner(origT, p, substitutes);
      if (origSwap) {
        conflicts.push({
          period: p,
          reason: `第 ${p} 節互調衝突：「${origT}」已設定與「${origSwap.partner}」互調監考，請先刪除該互調紀錄再安排請假代課。`
        });
      }

      // 0b. 檢查「連環請假」：目前請假老師 (origT) 是否已被排定在本節代理其他老師
      Object.keys(effSubMap).forEach(otherOrig => {
        if (otherOrig !== origT && effSubMap[otherOrig] === origT) {
          const otherCls = Object.keys(pSched).find(cls => pSched[cls] && pSched[cls].t === otherOrig);
          if (otherCls) {
            const otherGrade = Number(otherCls[0]);
            const otherDuty = getDutyLabelForOrigClass(otherCls, otherGrade, rule.shift, counts, !!rule.examGrades[otherGrade]);
            conflicts.push({
              period: p,
              reason: `第 ${p} 節連環請假衝突：「${origT}」已被排定代理 ${otherOrig}（${otherDuty}），請先刪除或改派 ${otherOrig} 的代課紀錄，避免監考名單錯誤。`
            });
          }
        }
      });

      // 找出請假老師在本節原本有課的班級
      const origClasses = Object.keys(pSched).filter(cls => pSched[cls] && pSched[cls].t === origT);
      if (!origClasses.length) return; // 請假老師本節原本就沒課，不會指派給代課老師

      origHasClassPeriods.push(p);

      // 若本次設定為「全天」，但該節已存在單節代課覆寫（單節優先於全天），此節實際上不會由 newT 監考
      if (period === 'ALL' && subMapP[origT]) {
        overriddenPeriods.push({ period: p, sub: subMapP[origT] });
        return;
      }

      affectedPeriods.push(p);
      const origCls = origClasses[0];
      const origGrade = Number(origCls[0]);
      const targetDuty = getDutyLabelForOrigClass(origCls, origGrade, rule.shift, counts, !!rule.examGrades[origGrade]);

      // 1a. 檢查代監考老師是否已設定雙師互調
      const newSwap = getSwapPartner(newT, p, substitutes);
      if (newSwap) {
        conflicts.push({
          period: p,
          reason: `第 ${p} 節互調衝突：「${newT}」已設定與「${newSwap.partner}」互調監考，不可再指派代理 ${origT}（${targetDuty}）。`
        });
      }

      // 1b. 檢查代監考老師自己該節是否已經請假
      if (effSubMap[newT]) {
        conflicts.push({
          period: p,
          reason: `第 ${p} 節衝突：「${newT}」已登錄請假（由 ${effSubMap[newT]} 代課），不可再安排代理 ${origT}（${targetDuty}）。`
        });
      }

      // 2. 檢查代監考老師在原課表該節是否已有課（含非考試年級原班自習）
      const newOwnClasses = Object.keys(pSched).filter(cls => pSched[cls] && pSched[cls].t === newT);
      if (newOwnClasses.length) {
        const ownCls = newOwnClasses[0];
        const ownEntry = pSched[ownCls];
        const ownGrade = Number(ownCls[0]);
        const ownDuty = getDutyLabelForOrigClass(ownCls, ownGrade, rule.shift, counts, !!rule.examGrades[ownGrade]);
        conflicts.push({
          period: p,
          reason: `第 ${p} 節衝堂：「${newT}」原本有課（原 ${ownCls} ${ownEntry.s || ''} → 須負責 ${ownDuty}），不可同時代理 ${origT}（${targetDuty}）。`
        });
      }

      // 3. 檢查代監考老師該節是否已被指派代理其他老師（依單節覆寫全天後的實際生效指派判定）
      const alreadySubFor = new Set();
      Object.keys(effSubMap).forEach(otherOrig => {
        if (otherOrig !== origT && effSubMap[otherOrig] === newT) {
          const otherHasClass = Object.keys(pSched).some(cls => pSched[cls] && pSched[cls].t === otherOrig);
          if (otherHasClass) alreadySubFor.add(otherOrig);
        }
      });
      alreadySubFor.forEach(otherOrig => {
        const otherCls = Object.keys(pSched).find(cls => pSched[cls] && pSched[cls].t === otherOrig);
        const otherGrade = Number(otherCls[0]);
        const otherDuty = getDutyLabelForOrigClass(otherCls, otherGrade, rule.shift, counts, !!rule.examGrades[otherGrade]);
        conflicts.push({
          period: p,
          reason: `第 ${p} 節重複代課：「${newT}」已被指派代理 ${otherOrig}（${otherDuty}），不可同時代理 ${origT}（${targetDuty}）。`
        });
      });
    });

    return {
      hasConflict: conflicts.length > 0,
      conflicts,
      affectedPeriods,
      origHasClassPeriods,
      overriddenPeriods
    };
  }

  /**
   * 篩選指定日期與節次「完全空堂、可代理監考」的全校教師名單
   * （排除任何年級原課表有課、已請假、或已被指派代課的老師）
   */
  function getFreeTeachersForPeriod({
    dateStr,
    period,
    origTeacher,
    schedule,
    teachers,
    substitutes
  }) {
    if (!dateStr || !Array.isArray(teachers) || !teachers.length) {
      return { relevantPeriods: [], freeTeachers: [] };
    }
    const day = getDayNameFromDate(dateStr);
    const daySched = (schedule && schedule[day]) || {};
    const byTeacher = (substitutes && substitutes.byTeacher) || {};
    const origT = String(origTeacher || '').trim();

    let relevantPeriods = [];
    if (period === 'ALL') {
      if (!origT) return { relevantPeriods: [], freeTeachers: [] };
      for (let p = 1; p <= 7; p++) {
        const pSched = daySched[String(p)] || daySched[p] || {};
        const subMapP = byTeacher[String(p)] || byTeacher[p] || {};
        // 已有單節代課覆寫的節次，不列入全天代課空堂篩選條件
        if (subMapP[origT]) continue;
        if (Object.keys(pSched).some(cls => pSched[cls] && pSched[cls].t === origT)) {
          relevantPeriods.push(p);
        }
      }
    } else {
      relevantPeriods = [Number(period)];
    }

    if (!relevantPeriods.length) {
      return { relevantPeriods: [], freeTeachers: [] };
    }

    const busySet = new Set();
    if (origT) busySet.add(origT);

    relevantPeriods.forEach(p => {
      const pSched = daySched[String(p)] || daySched[p] || {};
      const subMapP = byTeacher[String(p)] || byTeacher[p] || {};
      const subMapAll = byTeacher['ALL'] || {};

      // 原課表該節所有年級有課的老師皆視為忙碌（含非考試年級原班自習）
      Object.values(pSched).forEach(entry => {
        if (entry && entry.t) busySet.add(entry.t);
      });

      // 單節代課優先覆寫全天代課，已請假或本節實際被指派代課者皆視為不可用
      const effSubMap = Object.assign({}, subMapAll, subMapP);
      Object.keys(effSubMap).forEach(k => {
        busySet.add(k);
        if (k !== origT && effSubMap[k]) {
          const hasCls = Object.keys(pSched).some(cls => pSched[cls] && pSched[cls].t === k);
          if (hasCls) busySet.add(effSubMap[k]);
        }
      });
    });

    const freeTeachers = teachers.filter(t => !busySet.has(t));
    return { relevantPeriods, freeTeachers };
  }

  /**
   * 掃描指定日期全天（1～7 節）是否存在同節衝堂（同一老師負責 2 班以上，或已請假老師仍被指派監考）
   */
  function detectAllDayConflicts({
    dateStr,
    schedule,
    classCounts,
    dayPlans,
    substitutes,
    examMeta,
    liveOverride = null
  }) {
    if (!dateStr) return [];
    const day = getDayNameFromDate(dateStr);
    const daySched = (schedule && schedule[day]) || {};
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const byTeacher = (substitutes && substitutes.byTeacher) || {};
    const result = [];

    for (let p = 1; p <= 7; p++) {
      const pSched = daySched[String(p)] || daySched[p] || {};
      const rule = getEffectivePeriodRule({ dateStr, period: p, liveOverride, dayPlans, examMeta });
      const subMapP = byTeacher[String(p)] || byTeacher[p] || {};
      const subMapAll = byTeacher['ALL'] || {};
      const effSubMap = Object.assign({}, subMapAll, subMapP);
      const teacherDuties = {};

      Object.keys(pSched).sort().forEach(origCls => {
        const entry = pSched[origCls];
        if (!entry || !entry.t) return;
        const origT = entry.t;
        const swapInfo = getSwapPartner(origT, p, substitutes);
        const effectiveT = (swapInfo && swapInfo.partner) || effSubMap[origT] || origT;
        const grade = Number(origCls[0]);
        const hasExam = !!rule.examGrades[grade];
        const dutyLabel = getDutyLabelForOrigClass(origCls, grade, rule.shift, counts, hasExam);
        if (!teacherDuties[effectiveT]) teacherDuties[effectiveT] = [];
        teacherDuties[effectiveT].push(dutyLabel);
      });

      Object.keys(teacherDuties).forEach(t => {
        const isAlsoOnLeave = !!effSubMap[t];
        if (teacherDuties[t].length > 1 || (isAlsoOnLeave && teacherDuties[t].length > 0)) {
          const dutiesList = isAlsoOnLeave
            ? teacherDuties[t].concat([`已登錄請假（由 ${effSubMap[t]} 代課）`])
            : teacherDuties[t];
          result.push({
            period: p,
            teacher: t,
            duties: dutiesList
          });
        }
      });
    }

    return result;
  }


  /**
   * 檢查「雙師互調監考 (Swap)」是否合法（兩位老師皆須於該節原課表有課，且未請假、未代課、未重複互調）
   */
  function checkSwapConflicts({
    dateStr,
    period,
    teacherA,
    teacherB,
    schedule,
    classCounts,
    dayPlans,
    substitutes,
    examMeta
  }) {
    const tA = String(teacherA || '').trim();
    const tB = String(teacherB || '').trim();
    const p = Number(period);
    if (!dateStr || !p || !tA || !tB) {
      return { hasConflict: false, conflicts: [], dutyA: null, dutyB: null };
    }
    const conflicts = [];
    if (tA === tB) {
      conflicts.push({ reason: `互調的兩位老師不可為同一人（${tA}）。` });
      return { hasConflict: true, conflicts, dutyA: null, dutyB: null };
    }

    const day = getDayNameFromDate(dateStr);
    const daySched = (schedule && schedule[day]) || {};
    const pSched = daySched[String(p)] || daySched[p] || {};
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const rule = getEffectivePeriodRule({ dateStr, period: p, liveOverride: null, dayPlans, examMeta });

    const findDuty = (tName) => {
      const cls = Object.keys(pSched).sort().find(c => pSched[c] && pSched[c].t === tName);
      if (!cls) return null;
      const grade = Number(cls[0]);
      const hasExam = !!rule.examGrades[grade];
      const N = Number(counts[grade] || counts[String(grade)] || 22);
      let targetClass = cls;
      if (hasExam) {
        const origNum = Number(cls.slice(1));
        const targetNum = (((origNum - 1 + rule.shift) % N) + N) % N + 1;
        targetClass = `${grade}${String(targetNum).padStart(2, '0')}`;
      }
      return {
        origClass: cls,
        origSubject: pSched[cls].s || '',
        targetClass,
        grade,
        hasExam,
        examSubject: (rule.subjects && rule.subjects[grade]) || '',
        label: hasExam ? `${targetClass} 班` : `${cls} 班（原班自習）`
      };
    };

    const dutyA = findDuty(tA);
    const dutyB = findDuty(tB);

    if (!dutyA) conflicts.push({ reason: `第 ${p} 節課表中查無「${tA}」的任課班級（若為單方空堂代課，請使用「請假排代」模式）。` });
    if (!dutyB) conflicts.push({ reason: `第 ${p} 節課表中查無「${tB}」的任課班級（若為單方空堂代課，請使用「請假排代」模式）。` });

    const byTeacher = (substitutes && substitutes.byTeacher) || {};
    const effSubMap = Object.assign({}, byTeacher['ALL'] || {}, byTeacher[String(p)] || byTeacher[p] || {});

    [tA, tB].forEach(t => {
      if (effSubMap[t]) {
        conflicts.push({ reason: `第 ${p} 節衝突：「${t}」已登錄請假（由 ${effSubMap[t]} 代課），請先刪除該代課紀錄。` });
      }
      const alreadySubFor = Object.keys(effSubMap).find(orig => effSubMap[orig] === t && Object.keys(pSched).some(c => pSched[c] && pSched[c].t === orig));
      if (alreadySubFor) {
        conflicts.push({ reason: `第 ${p} 節衝突：「${t}」已被指派代理「${alreadySubFor}」，請先刪除該代課紀錄。` });
      }
      const existingSwap = getSwapPartner(t, p, substitutes);
      if (existingSwap) {
        conflicts.push({ reason: `第 ${p} 節衝突：「${t}」已設定與「${existingSwap.partner}」互調監考，請先刪除原互調紀錄。` });
      }
    });

    return { hasConflict: conflicts.length > 0, conflicts, dutyA, dutyB };
  }

  /**
   * 展開某日期全部生效的代課與互調明細（供一鍵補印異動班級、以及全學期鐘點統計 CSV 使用）
   */
  function expandDaySubstituteDuties({
    dateStr,
    schedule,
    classCounts,
    dayPlans,
    substitutes,
    examMeta
  }) {
    if (!dateStr || !substitutes) return [];
    const day = getDayNameFromDate(dateStr);
    const daySched = (schedule && schedule[day]) || {};
    const counts = classCounts || DEFAULT_CLASS_COUNTS;
    const byTeacher = substitutes.byTeacher || {};
    const swaps = substitutes.swaps || {};
    const rows = [];

    for (let p = 1; p <= 7; p++) {
      const pSched = daySched[String(p)] || daySched[p] || {};
      const rule = getEffectivePeriodRule({ dateStr, period: p, liveOverride: null, dayPlans, examMeta });
      const subMapP = byTeacher[String(p)] || byTeacher[p] || {};
      const subMapAll = byTeacher['ALL'] || {};
      const effSubMap = Object.assign({}, subMapAll, subMapP);
      const pSwaps = swaps[String(p)] || swaps[p] || {};

      // 1. 互調監考
      Object.keys(pSwaps).forEach(key => {
        const s = pSwaps[key];
        if (!s || !s.t1 || !s.t2) return;
        [[s.t1, s.t2], [s.t2, s.t1]].forEach(([origT, newT]) => {
          Object.keys(pSched).sort().forEach(origCls => {
            const entry = pSched[origCls];
            if (!entry || entry.t !== origT) return;
            const grade = Number(origCls[0]);
            const hasExam = !!rule.examGrades[grade];
            const N = Number(counts[grade] || counts[String(grade)] || 22);
            let targetClass = origCls;
            if (hasExam) {
              const origNum = Number(origCls.slice(1));
              const targetNum = (((origNum - 1 + rule.shift) % N) + N) % N + 1;
              targetClass = `${grade}${String(targetNum).padStart(2, '0')}`;
            }
            rows.push({
              dateStr, day, period: p,
              kind: 'swap',
              sourcePeriodKey: String(p),
              sourceKey: key,
              origTeacher: origT,
              newTeacher: newT,
              leaveNote: s.note || '互調監考',
              origClass: origCls,
              targetClass,
              grade,
              hasExam,
              examSubject: hasExam ? ((rule.subjects && rule.subjects[grade]) || '') : (entry.s || '自習')
            });
          });
        });
      });

      // 2. 請假排代（依單節覆寫全天後的實際生效人展開）
      Object.keys(effSubMap).forEach(origT => {
        const newT = effSubMap[origT];
        if (!newT) return;
        // 若該老師此節已設互調，互調優先（不重複計入）
        if (getSwapPartner(origT, p, substitutes)) return;
        const isSingle = !!subMapP[origT];
        const sourcePeriodKey = isSingle ? String(p) : 'ALL';
        const leaveNote = getSubNoteText(origT, p, substitutes);

        Object.keys(pSched).sort().forEach(origCls => {
          const entry = pSched[origCls];
          if (!entry || entry.t !== origT) return;
          const grade = Number(origCls[0]);
          const hasExam = !!rule.examGrades[grade];
          const N = Number(counts[grade] || counts[String(grade)] || 22);
          let targetClass = origCls;
          if (hasExam) {
            const origNum = Number(origCls.slice(1));
            const targetNum = (((origNum - 1 + rule.shift) % N) + N) % N + 1;
            targetClass = `${grade}${String(targetNum).padStart(2, '0')}`;
          }
          rows.push({
            dateStr, day, period: p,
            kind: 'sub',
            sourcePeriodKey,
            sourceKey: origT,
            origTeacher: origT,
            newTeacher: newT,
            leaveNote,
            origClass: origCls,
            targetClass,
            grade,
            hasExam,
            examSubject: hasExam ? ((rule.subjects && rule.subjects[grade]) || '') : (entry.s || '自習')
          });
        });
      });
    }

    return rows;
  }

  return {
    DEFAULT_ADVANCE_MINUTES,
    DEFAULT_SCHEDULES,
    REGULAR_EXAM_SUBTITLES,
    LEAVE_TYPES,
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
    getCategorySubtitle,
    getDayPlanSubtitle,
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
    parseCampusSnapshot,
    parseStudentCountsFromJson,
    getSwapPartner,
    getSubNoteText,
    checkSubstituteConflicts,
    checkSwapConflicts,
    getFreeTeachersForPeriod,
    detectAllDayConflicts,
    expandDaySubstituteDuties
  };
})();
