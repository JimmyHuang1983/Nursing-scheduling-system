import { isRedDay } from './taiwanHolidays';

function autoGenerateSchedule(
  scheduleData,
  availableShifts,
  daysInMonth,
  params,
  mutualSupport,
  nurseTags = {},
  options = {}
) {
  const { showFn = false, conflictOverrides = {} } = options;

  // 從傳入的資料中獲取元數據
  const { year, month } = scheduleData.__meta;
  const userPrefilledSchedule = JSON.parse(JSON.stringify(scheduleData));
  delete userPrefilledSchedule.__meta;

  const nurses = Object.keys(userPrefilledSchedule);
  const { minOff, maxConsecutive } = params;
  const normalMaxWorkDays = Math.max(0, daysInMonth - minOff);

  // 取得實際排班順序（若關閉 Fn 班，則不包含 Fn）
  const activeShiftsOrder = showFn ? ['Fn', 'N', 'E', 'D'] : ['N', 'E', 'D'];
  const getRequired = (shift) => {
    if (shift === 'Fn' && !showFn) return 0;
    return params[shift] || 0;
  };

  // --- 判斷該格是否為「鎖定保護格」 ---
  // 包含：1. 使用者原本已填入的內容 (如 R, 公, D/E/N 等)
  //       2. 被管理員從 R 手動改為 D/E/N 的 conflictOverrides 格
  const isCellLocked = (nurse, day) => {
    if (userPrefilledSchedule[nurse]?.[day] !== '') return true;
    if (conflictOverrides?.[nurse]?.[day]) return true;
    return false;
  };

  // --- 特殊身分規則輔助函式 ---
  const getNurseTag = (nurse) => nurseTags[nurse] || null;

  const isBlockedByRedDay = (nurse, day) => {
    const tag = getNurseTag(nurse);
    if (!tag) return false;
    if (tag.type === 'ND' || tag.type === 'UN') {
      return isRedDay(year, month, day);
    }
    return false;
  };

  const getMaxWorkDays = (nurse) => {
    const tag = getNurseTag(nurse);
    if (!tag) return Infinity;
    if (tag.type === 'HALF') {
      return Math.floor(normalMaxWorkDays / 2);
    }
    if (tag.type === 'UN') {
      return tag.maxWorkDays !== undefined ? Number(tag.maxWorkDays) : 10;
    }
    return Infinity;
  };

  const hasSpecialWorkCap = (nurse) => {
    const tag = getNurseTag(nurse);
    return tag && (tag.type === 'HALF' || tag.type === 'UN');
  };

  const getShiftCounts = (sch, nurseList) => {
    const counts = {};
    nurseList.forEach((nurse) => {
      counts[nurse] = { D: 0, E: 0, N: 0, Fn: 0, OFF: 0, R: 0, 公: 0, work: 0, off: 0 };
      if (sch[nurse]) {
        sch[nurse].forEach((shift) => {
          if (counts[nurse][shift] !== undefined) counts[nurse][shift]++;
          if (['D', 'E', 'N', 'Fn'].includes(shift)) counts[nurse].work++;
          else if (['OFF', 'R', '公'].includes(shift)) counts[nurse].off++;
        });
      }
    });
    return counts;
  };

  const checkConsecutive = (sch, nurse, day) => {
    let consecutive = 0;
    for (let i = day - 1; i >= 0; i--) {
      if (['D', 'E', 'N', 'Fn'].includes(sch[nurse][i])) consecutive++;
      else break;
    }
    return consecutive < maxConsecutive;
  };

  const isShiftSequenceValid = (schedule, nurse, day, newShift) => {
    if (['OFF', 'R', '公', ''].includes(newShift)) return true;
    if (day > 0) {
      const prevShift = schedule[nurse][day - 1];
      if (prevShift === 'N' && (newShift === 'D' || newShift === 'E' || newShift === 'Fn'))
        return false;
      if (prevShift === 'E' && newShift === 'D') return false;
      if (prevShift === 'Fn' && newShift === 'D') return false;
    }
    if (day < daysInMonth - 1) {
      const nextShift = schedule[nurse][day + 1];
      if (newShift === 'N' && (nextShift === 'D' || nextShift === 'E' || nextShift === 'Fn'))
        return false;
    }
    return true;
  };

  const canAssignShift = (currentSchedule, nurse, day, shift, currentWorkCount) => {
    if (isCellLocked(nurse, day)) return false;
    if (currentSchedule[nurse][day] !== '') return false;
    if (!availableShifts[shift]?.includes(nurse)) return false;
    if (isBlockedByRedDay(nurse, day)) return false;
    if (currentWorkCount >= getMaxWorkDays(nurse)) return false;
    if (!checkConsecutive(currentSchedule, nurse, day)) return false;
    if (!isShiftSequenceValid(currentSchedule, nurse, day, shift)) return false;
    return true;
  };

  // --- 演算法主體 ---
  let bestSchedule = {};
  let bestScore = Infinity;

  for (let attempt = 0; attempt < 25; attempt++) {
    const currentSchedule = JSON.parse(JSON.stringify(userPrefilledSchedule));
    const shuffledNurses = [...nurses].sort(() => Math.random() - 0.5);

    // 步驟 0: 先將「ND」與「UN」人員在紅字假日的空格填上 'OFF'（不動鎖定格）
    shuffledNurses.forEach((nurse) => {
      for (let day = 0; day < daysInMonth; day++) {
        if (!isCellLocked(nurse, day) && currentSchedule[nurse][day] === '' && isBlockedByRedDay(nurse, day)) {
          currentSchedule[nurse][day] = 'OFF';
        }
      }
    });

    // 步驟 1: 人力優先，填滿每日各班別基礎人力
    for (let day = 0; day < daysInMonth; day++) {
      for (const shift of activeShiftsOrder) {
        const required = getRequired(shift);
        let assignedCount = nurses.filter((n) => currentSchedule[n][day] === shift).length;

        const shiftCounts = getShiftCounts(currentSchedule, shuffledNurses);
        const candidates = shuffledNurses
          .filter((n) => canAssignShift(currentSchedule, n, day, shift, shiftCounts[n].work))
          .sort((a, b) => shiftCounts[a].work - shiftCounts[b].work);

        for (const candidate of candidates) {
          if (assignedCount >= required) break;
          currentSchedule[candidate][day] = shift;
          assignedCount++;
        }
      }
    }

    // 步驟 2: 公平性調整，優先把休假補滿
    shuffledNurses.forEach((nurse) => {
      const shiftCounts = getShiftCounts(currentSchedule, nurses);
      let currentOffs = shiftCounts[nurse].off;
      const targetMinOff = hasSpecialWorkCap(nurse)
        ? Math.max(minOff, daysInMonth - getMaxWorkDays(nurse))
        : minOff;

      if (currentOffs < targetMinOff) {
        for (let day = 0; day < daysInMonth; day++) {
          if (!isCellLocked(nurse, day) && currentSchedule[nurse][day] === '' && currentOffs < targetMinOff) {
            currentSchedule[nurse][day] = 'OFF';
            currentOffs++;
          }
        }
      }
    });

    // 步驟 3: 將所有剩餘的空格都先填上 'OFF'
    shuffledNurses.forEach((nurse) => {
      for (let day = 0; day < daysInMonth; day++) {
        if (!isCellLocked(nurse, day) && currentSchedule[nurse][day] === '') {
          currentSchedule[nurse][day] = 'OFF';
        }
      }
    });

    // 步驟 4: 夜班人力互相支援 (Swap)
    if (mutualSupport) {
      for (let day = 0; day < daysInMonth; day++) {
        let currentNCount = nurses.filter((n) => currentSchedule[n][day] === 'N').length;

        while (currentNCount < getRequired('N')) {
          const finalCounts = getShiftCounts(currentSchedule, nurses);

          const candidates = shuffledNurses
            .filter(
              (nurse) =>
                !isCellLocked(nurse, day) &&
                currentSchedule[nurse][day] === 'OFF' &&
                availableShifts['E']?.includes(nurse) &&
                !isBlockedByRedDay(nurse, day) &&
                finalCounts[nurse].work < getMaxWorkDays(nurse) &&
                finalCounts[nurse].off > minOff &&
                (day + 1 >= daysInMonth || currentSchedule[nurse][day + 1] !== 'E') &&
                (day === 0 || currentSchedule[nurse][day - 1] !== 'E') &&
                checkConsecutive(currentSchedule, nurse, day)
            )
            .sort((a, b) => finalCounts[b].off - finalCounts[a].off);

          if (candidates.length > 0) {
            const supportNurse = candidates[0];
            currentSchedule[supportNurse][day] = 'N';
            currentNCount++;
          } else {
            break;
          }
        }
      }
    }

    // 步驟 5: 最終公平性優化 (Swap)
    const regularNurses = nurses.filter((n) => !hasSpecialWorkCap(n));
    for (let i = 0; i < 50; i++) {
      if (regularNurses.length < 2) break;
      const finalCounts = getShiftCounts(currentSchedule, regularNurses);
      const sortedByOff = Object.entries(finalCounts).sort(([, a], [, b]) => a.off - b.off);

      const leastRestedNurse = sortedByOff[0][0];
      const mostRestedNurse = sortedByOff[sortedByOff.length - 1][0];

      if (finalCounts[mostRestedNurse].off - finalCounts[leastRestedNurse].off > 1) {
        let swapped = false;
        for (let day = 0; day < daysInMonth; day++) {
          const mostShift = currentSchedule[mostRestedNurse][day];
          const leastShift = currentSchedule[leastRestedNurse][day];

          if (
            !isCellLocked(mostRestedNurse, day) &&
            !isCellLocked(leastRestedNurse, day) &&
            mostShift === 'OFF' &&
            ['D', 'E', 'N', 'Fn'].includes(leastShift)
          ) {
            if (
              availableShifts[leastShift]?.includes(mostRestedNurse) &&
              !isBlockedByRedDay(mostRestedNurse, day) &&
              checkConsecutive(currentSchedule, mostRestedNurse, day) &&
              isShiftSequenceValid(currentSchedule, mostRestedNurse, day, leastShift)
            ) {
              currentSchedule[mostRestedNurse][day] = leastShift;
              currentSchedule[leastRestedNurse][day] = 'OFF';
              swapped = true;
              break;
            }
          }
        }
        if (!swapped) break;
      } else {
        break;
      }
    }

    // --- 最終評分 ---
    let shortage = 0;
    for (let day = 0; day < daysInMonth; day++) {
      for (const shift of activeShiftsOrder) {
        const required = getRequired(shift);
        const actual = nurses.filter((n) => currentSchedule[n][day] === shift).length;
        if (actual < required) shortage += required - actual;
      }
    }

    const evalNurses = regularNurses.length > 0 ? regularNurses : nurses;
    const finalShiftCounts = getShiftCounts(currentSchedule, evalNurses);
    const offDaysArray = Object.values(finalShiftCounts).map((counts) => counts.off);
    const averageOffDays =
      offDaysArray.reduce((sum, val) => sum + val, 0) / (offDaysArray.length || 1);
    const variance =
      offDaysArray.reduce((sum, val) => sum + Math.pow(val - averageOffDays, 2), 0) /
      (offDaysArray.length || 1);

    const totalScore = shortage * 1000 + variance;

    if (totalScore < bestScore) {
      bestScore = totalScore;
      bestSchedule = JSON.parse(JSON.stringify(currentSchedule));
    }
  }

  bestSchedule.__meta = { year, month };
  return bestSchedule;
}

export default autoGenerateSchedule;
