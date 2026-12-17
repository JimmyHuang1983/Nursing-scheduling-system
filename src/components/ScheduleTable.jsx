import React, { useState, useEffect } from 'react';
import { getNationalHolidayName, isRedDay } from '../utils/taiwanHolidays';

// 輔助函式：找出連續上班超時的區間
const getOverlappingRanges = (shifts, maxConsecutive) => {
  const ranges = [];
  let currentRangeStart = -1;
  let consecutiveCount = 0;
  (shifts || []).forEach((shift, index) => {
    if (['D', 'E', 'N', 'Fn'].includes(shift)) {
      if (currentRangeStart === -1) currentRangeStart = index;
      consecutiveCount++;
    } else {
      if (consecutiveCount > maxConsecutive) {
        ranges.push({ start: currentRangeStart, end: index - 1 });
      }
      currentRangeStart = -1;
      consecutiveCount = 0;
    }
  });
  if (consecutiveCount > maxConsecutive) {
    ranges.push({ start: currentRangeStart, end: (shifts || []).length - 1 });
  }
  return ranges;
};

function ScheduleTable({
  schedule,
  setSchedule,
  daysInMonth,
  availableShifts,
  params,
  userPrefills,
  leaveLimits = { maxPersonalR: 3, maxDailyR: 2 },
  nurseTags = {},
  showFn = false,
  isAdmin = true,
  currentUserNurseName = null,
  isPreScheduleLocked = false,
  conflictOverrides = {},
  mappingList = [],
  onCellChange,
}) {
  const [hoveredCell, setHoveredCell] = useState({ nurse: null, day: null });
  const [focusedNurse, setFocusedNurse] = useState('');
  const [hideOthersInFocus, setHideOthersInFocus] = useState(false);

  // 若為 Member 且有對應姓名，預設自動聚焦在自己
  useEffect(() => {
    if (!isAdmin && currentUserNurseName && !focusedNurse) {
      setFocusedNurse(currentUserNurseName);
    }
  }, [isAdmin, currentUserNurseName, focusedNurse]);

  // 依據 showFn 開關動態決定下拉選單選項
  const shiftOptions = showFn
    ? ['', 'R', '公', 'D', 'E', 'N', 'Fn', 'OFF']
    : ['', 'R', '公', 'D', 'E', 'N', 'OFF'];

  // Member 預班時僅允許填寫 空白 / R / 公
  const memberShiftOptions = ['', 'R', '公'];

  const handleChange = (nurse, day, value) => {
    if (onCellChange) {
      onCellChange(nurse, day, value);
    } else {
      const updatedSchedule = { ...schedule, [nurse]: [...schedule[nurse]] };
      updatedSchedule[nurse][day] = value;
      setSchedule(updatedSchedule);
    }
  };

  const year = schedule.__meta?.year || new Date().getFullYear();
  const month =
    schedule.__meta?.month !== undefined ? schedule.__meta.month : new Date().getMonth();
  const normalMaxWorkDays = Math.max(0, daysInMonth - (params.minOff || 0));

  // 建立姓名 -> 員編的對照表，以及依員編由小到大排序的函式
  const getEmpId = (name) => {
    const found = mappingList.find((m) => m.name === name);
    return found?.empId ? String(found.empId).trim() : '';
  };

  const sortByEmpId = (list) => {
    return [...list].sort((a, b) => {
      const idA = getEmpId(a);
      const idB = getEmpId(b);
      if (idA && idB) {
        return idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (idA) return -1;
      if (idB) return 1;
      return a.localeCompare(b, 'zh-Hant');
    });
  };

  const nurseList = Object.keys(schedule).filter((key) => key !== '__meta');
  const fnNurses = showFn
    ? sortByEmpId(nurseList.filter((nurse) => availableShifts['Fn']?.includes(nurse)))
    : [];
  const dNurses = sortByEmpId(
    nurseList.filter((nurse) => availableShifts['D']?.includes(nurse) && !fnNurses.includes(nurse))
  );
  const eNurses = sortByEmpId(nurseList.filter((nurse) => availableShifts['E']?.includes(nurse)));
  const nNurses = sortByEmpId(nurseList.filter((nurse) => availableShifts['N']?.includes(nurse)));

  // 計算單日預假 (R) 總人數
  const dailyRCounts = Array.from({ length: daysInMonth }, (_, day) => {
    return nurseList.reduce((count, nurse) => {
      return schedule[nurse] && schedule[nurse][day] === 'R' ? count + 1 : count;
    }, 0);
  });

  // 計算每日星期與台灣國定假日資訊
  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const dayMetaList = Array.from({ length: daysInMonth }, (_, i) => {
    const date = new Date(year, month, i + 1);
    const dayOfWeek = date.getDay();
    const holidayName = getNationalHolidayName(year, month, i);
    const redDay = isRedDay(year, month, i);
    return {
      dayNum: i + 1,
      weekLabel: weekDays[dayOfWeek],
      holidayName,
      isRedDay: redDay,
    };
  });

  const getTagInfo = (nurse) => {
    const tag = nurseTags[nurse];
    if (!tag || !tag.type) return null;
    if (tag.type === 'ND') {
      return {
        text: 'ND',
        color: '#d97706',
        title: 'ND (見紅就休：週六日及國定假日不排班)',
        maxWorkDays: Infinity,
        noRedDayWork: true,
      };
    }
    if (tag.type === 'HALF') {
      const cap = Math.floor(normalMaxWorkDays / 2);
      return {
        text: `半:${cap}天`,
        color: '#059669',
        title: `半職人員 (本月最多上班 ${cap} 天)`,
        maxWorkDays: cap,
        noRedDayWork: false,
      };
    }
    if (tag.type === 'UN') {
      const cap = tag.maxWorkDays !== undefined ? Number(tag.maxWorkDays) : 10;
      return {
        text: `UN:${cap}天`,
        color: '#db2777',
        title: `UN (見紅就休，且本月最多上班 ${cap} 天)`,
        maxWorkDays: cap,
        noRedDayWork: true,
      };
    }
    return null;
  };

  // 判斷某一列是否允許目前登入者編輯
  const canEditRow = (nurse) => {
    if (isAdmin) return true;
    if (isPreScheduleLocked) return false;
    return currentUserNurseName === nurse;
  };

  // expectedShift: 該區塊預期的正常班別 ('D' | 'Fn' | 'E' | 'N')
  const renderNurseRows = (nursesToRender, expectedShift = null) => {
    if (!nursesToRender || nursesToRender.length === 0) return null;

    const filteredNurses =
      focusedNurse && hideOthersInFocus
        ? nursesToRender.filter((n) => n === focusedNurse)
        : nursesToRender;

    return filteredNurses.map((nurse, rowIdx) => {
      if (!schedule[nurse]) return null;

      const shifts = schedule[nurse];
      const workDays = shifts.filter((s) => ['D', 'E', 'N', 'Fn'].includes(s)).length;
      const offDays = shifts.filter((s) => s === 'OFF' || s === 'R' || s === '公').length;
      const personalRCount = shifts.filter((s) => s === 'R').length;
      const isPersonalROver = personalRCount > (leaveLimits.maxPersonalR ?? 99);

      const tagInfo = getTagInfo(nurse);
      const isWorkCapExceeded = tagInfo && workDays > tagInfo.maxWorkDays;
      const isOffDayShortage =
        !tagInfo?.maxWorkDays || tagInfo.maxWorkDays === Infinity
          ? offDays < params.minOff
          : isWorkCapExceeded;

      const consecutiveRanges = getOverlappingRanges(shifts, params.maxConsecutive);
      const rowEditable = canEditRow(nurse);

      const isRowHovered = hoveredCell.nurse === nurse;
      const isFocusedTarget = focusedNurse === nurse;
      const isDimmed = focusedNurse && !isFocusedTarget && !hideOthersInFocus;
      const zebraClass = rowIdx % 2 === 1 ? 'zebra-even-row' : 'zebra-odd-row';

      return (
        <tr
          key={nurse}
          className={`${zebraClass} ${isRowHovered ? 'crosshair-row-active' : ''} ${
            isFocusedTarget ? 'focused-nurse-row' : ''
          } ${isDimmed ? 'dimmed-nurse-row' : ''} ${!rowEditable ? 'readonly-row' : ''}`}
        >
          <td
            className={`emp-id-cell sticky-col-empid ${
              isRowHovered ? 'crosshair-header-active' : ''
            }`}
          >
            {getEmpId(nurse) || '-'}
          </td>
          <td
            className={`nurse-name-cell sticky-col-left ${
              isRowHovered ? 'crosshair-header-active' : ''
            }`}
            title={`${nurse}｜上班 ${workDays} 天 / 休假 ${offDays} 天 / 預假(R) ${personalRCount} 天${
              tagInfo ? `｜${tagInfo.title}` : ''
            }${!rowEditable ? ' (唯讀)' : ''}`}
          >
            <div className="nurse-name-wrapper">
              <span>
                {nurse}
                {!isAdmin && currentUserNurseName === nurse && (
                  <span className="self-badge" title="這是您的專屬列">
                    我
                  </span>
                )}
              </span>
              <div className="nurse-sub-badges">
                {tagInfo && (
                  <span
                    className="table-special-badge"
                    style={{ backgroundColor: tagInfo.color }}
                  >
                    {tagInfo.text}
                  </span>
                )}
                {isPersonalROver && (
                  <span
                    className="r-limit-badge"
                    title={`預假已達 ${personalRCount} 天，超過上限 ${leaveLimits.maxPersonalR} 天！`}
                  >
                    R超({personalRCount})
                  </span>
                )}
              </div>
            </div>
          </td>

          {shifts.map((s, i) => {
            const isWorkShift = ['D', 'E', 'N', 'Fn'].includes(s);
            const isCrossShift = Boolean(
              expectedShift && isWorkShift && s !== expectedShift
            );
            const isOver = consecutiveRanges.some((range) => i >= range.start && i <= range.end);

            const prevShift = i > 0 ? shifts[i - 1] : null;
            const isInvalidSequence =
              (prevShift === 'N' && (s === 'D' || s === 'E' || s === 'Fn')) ||
              (prevShift === 'E' && s === 'D') ||
              (prevShift === 'Fn' && s === 'D');

            const isPrefilled = userPrefills[nurse]?.[i] && userPrefills[nurse]?.[i] !== '';
            const isConflictOverride = Boolean(conflictOverrides?.[nurse]?.[i]);
            const dayMeta = dayMetaList[i];
            const isColHovered = hoveredCell.day === i;
            const isExactTarget = isRowHovered && isColHovered;

            const isRedDayViolation = tagInfo?.noRedDayWork && dayMeta?.isRedDay && isWorkShift;
            const isDailyROver = s === 'R' && dailyRCounts[i] > (leaveLimits.maxDailyR ?? 99);
            const isCellROver = s === 'R' && (isPersonalROver || isDailyROver);

            let cellClassName = '';
            if (dayMeta?.isRedDay) cellClassName += ' weekend-col-cell';
            if (isColHovered) cellClassName += ' crosshair-col-active';
            if (isExactTarget) cellClassName += ' crosshair-target-cell';
            if (isOver || isRedDayViolation) cellClassName += ' over-consecutive-cell';
            if (isInvalidSequence) cellClassName += ' invalid-sequence-cell';
            if (isPrefilled) cellClassName += ' prefilled-cell';
            if (isCellROver) cellClassName += ' r-over-limit-cell';
            if (isConflictOverride) cellClassName += ' conflict-override-cell';
            if (isCrossShift) cellClassName += ' cross-shift-cell';

            let cellTooltip = undefined;
            if (isConflictOverride) {
              cellTooltip = `📌 衝突調整標記：原為 Member 預假 (R)，已由管理員手動調整為 ${s} 班（AI 產生/優化班表時會鎖定保護，不會覆蓋）`;
            } else if (isRedDayViolation) {
              cellTooltip = `⚠️ 違規提醒：${nurse} 具有 [${tagInfo.text}] 屬性（見紅就休），${
                dayMeta.holidayName ? `當日為「${dayMeta.holidayName}」` : '當日為週末紅字'
              }不應排班！`;
            } else if (isCellROver) {
              cellTooltip = `⚠️ 預假(R)超標警告！個人已休 ${personalRCount}/${leaveLimits.maxPersonalR} 天，當日預假 ${dailyRCounts[i]}/${leaveLimits.maxDailyR} 人`;
            } else if (isCrossShift) {
              cellTooltip = `🔀 花班提醒：此區塊為 ${expectedShift} 班，但當日排了 ${s} 班`;
            }

            // 決定此格的選項：Admin 可選所有班別；Member 僅能預排 R / 公（若原本是排好的班別則顯示目前值並鎖定）
            const isCellEditable =
              rowEditable && (isAdmin || ['', 'R', '公'].includes(s || ''));
            const optionsToUse = isAdmin ? shiftOptions : memberShiftOptions;

            return (
              <td
                key={i}
                className={cellClassName.trim()}
                onMouseEnter={() => setHoveredCell({ nurse, day: i })}
                onMouseLeave={() => setHoveredCell({ nurse: null, day: null })}
                title={cellTooltip}
              >
                {isConflictOverride && (
                  <span className="conflict-corner-mark" title="原預假 R"></span>
                )}
                {isCellEditable ? (
                  <select
                    value={s || ''}
                    onChange={(e) => handleChange(nurse, i, e.target.value)}
                  >
                    {optionsToUse.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="readonly-cell-text">{s || ''}</span>
                )}
              </td>
            );
          })}

          <td
            className={isOffDayShortage ? 'shortage-cell' : 'off-day-cell'}
            title={
              isWorkCapExceeded
                ? `⚠️ 上班天數超標！已上 ${workDays} 天，超過上限 ${tagInfo.maxWorkDays} 天`
                : `上班 ${workDays} 天 / 休假 ${offDays} 天`
            }
          >
            {offDays}
          </td>
        </tr>
      );
    });
  };

  const renderTotalRow = (shift) => {
    const dailyTotals = Array.from({ length: daysInMonth }, (_, day) => {
      return nurseList.reduce((count, nurse) => {
        return schedule[nurse] && schedule[nurse][day] === shift ? count + 1 : count;
      }, 0);
    });

    return (
      <tr className="sum-row">
        <td className="sticky-col-empid"></td>
        <td className="sticky-col-left">{shift} 班總計</td>
        {dailyTotals.map((total, i) => {
          const required = params[shift] || 0;
          let cellClass = dayMetaList[i]?.isRedDay ? 'weekend-col-cell ' : '';
          if (total < required) {
            cellClass += 'shortage-cell';
          } else if (total > required) {
            cellClass += 'surplus-cell';
          }

          return (
            <td key={`total-${shift}-${i}`} className={cellClass.trim()}>
              {total}
            </td>
          );
        })}
        <td></td>
      </tr>
    );
  };

  const renderDailyRRow = () => {
    return (
      <tr className="sum-row r-summary-row">
        <td className="sticky-col-empid"></td>
        <td className="sticky-col-left" title={`單日預假上限：${leaveLimits.maxDailyR} 人`}>
          預假(R)人數
        </td>
        {dailyRCounts.map((rCount, i) => {
          const isOver = rCount > (leaveLimits.maxDailyR ?? 99);
          let cellClass = dayMetaList[i]?.isRedDay ? 'weekend-col-cell ' : '';
          if (isOver) cellClass += 'r-over-limit-cell';

          return (
            <td
              key={`r-total-${i}`}
              className={cellClass.trim()}
              title={isOver ? `⚠️ 當日預假 ${rCount} 人，超過上限 ${leaveLimits.maxDailyR} 人` : ''}
            >
              {rCount}
            </td>
          );
        })}
        <td></td>
      </tr>
    );
  };

  return (
    <div className="schedule-section-wrapper">
      {/* 表格上方閱讀輔助工具列 */}
      <div className="table-toolbar">
        <div className="focus-mode-controls">
          <label htmlFor="focus-nurse-select">
            <strong>🔍 個人聚焦模式：</strong>
          </label>
          <select
            id="focus-nurse-select"
            value={focusedNurse}
            onChange={(e) => setFocusedNurse(e.target.value)}
            className="focus-select"
          >
            <option value="">-- 顯示全部人員（正常檢視） --</option>
            {nurseList.map((name) => (
              <option key={name} value={name}>
                {name}
                {!isAdmin && currentUserNurseName === name ? ' (我)' : ''}
              </option>
            ))}
          </select>

          {focusedNurse && (
            <>
              <label className="focus-hide-checkbox">
                <input
                  type="checkbox"
                  checked={hideOthersInFocus}
                  onChange={(e) => setHideOthersInFocus(e.target.checked)}
                />
                只看此人（隱藏其他列並貼齊日期）
              </label>
              <button
                type="button"
                className="btn-clear-focus"
                onClick={() => {
                  setFocusedNurse('');
                  setHideOthersInFocus(false);
                }}
              >
                清除聚焦
              </button>
            </>
          )}
        </div>

        {/* 圖例說明 */}
        <div className="table-legend">
          <span className="legend-item">
            <i className="legend-box holiday-sample"></i>週末/國定假日
          </span>
          <span className="legend-item">
            <i className="legend-box prefilled-sample"></i>預填班別
          </span>
          <span className="legend-item">
            <i className="legend-box conflict-sample"></i>原預假(R)已調整
          </span>
          <span className="legend-item">
            <i className="legend-box cross-shift-sample"></i>花班
          </span>
          <span className="legend-item">
            <i className="legend-box shortage-sample"></i>人力/休假不足或違規
          </span>
          <span className="legend-item">
            <i className="legend-box r-over-sample"></i>預假(R)超標
          </span>
        </div>
      </div>

      {/* 雙向凍結捲動容器 */}
      <div className="schedule-scroll-container">
        <table className="schedule-table">
          <thead>
            <tr className="sticky-row-1">
              <th className="emp-id-header sticky-corner-empid">員編</th>
              <th className="nurse-name-header sticky-corner-top-left">護理師</th>
              {dayMetaList.map((d, idx) => (
                <th
                  key={d.dayNum}
                  title={d.holidayName ? `國定假日：${d.holidayName}` : undefined}
                  className={`${d.isRedDay ? 'weekend-header' : ''} ${
                    hoveredCell.day === idx ? 'crosshair-header-active' : ''
                  }`}
                >
                  {d.dayNum}
                </th>
              ))}
              <th className="off-day-header">休假</th>
            </tr>
            <tr className="weekday-row sticky-row-2">
              <th className="sticky-corner-empid-2"></th>
              <th className="sticky-corner-top-left-2">星期</th>
              {dayMetaList.map((d, idx) => (
                <th
                  key={idx}
                  title={d.holidayName ? `國定假日：${d.holidayName}` : undefined}
                  className={`${d.isRedDay ? 'weekend-header' : ''} ${
                    hoveredCell.day === idx ? 'crosshair-header-active' : ''
                  }`}
                >
                  {d.holidayName ? d.holidayName.slice(0, 2) : d.weekLabel}
                </th>
              ))}
              <th>天數</th>
            </tr>
          </thead>

          <tbody>
            {renderNurseRows(dNurses, 'D')}
            {showFn && renderNurseRows(fnNurses, 'Fn')}
            {renderTotalRow('D')}
            {showFn && renderTotalRow('Fn')}
          </tbody>

          <tbody>
            <tr className="spacer-row">
              <td colSpan={daysInMonth + 3}></td>
            </tr>
          </tbody>

          <tbody>
            {renderNurseRows(eNurses, 'E')}
            {renderTotalRow('E')}
          </tbody>

          <tbody>
            <tr className="spacer-row">
              <td colSpan={daysInMonth + 3}></td>
            </tr>
          </tbody>

          <tbody>
            {renderNurseRows(nNurses, 'N')}
            {renderTotalRow('N')}
            {renderDailyRRow()}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default ScheduleTable;
