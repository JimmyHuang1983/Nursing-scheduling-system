import React, { useState } from 'react';
import { getNationalHolidayName, isRedDay } from '../utils/taiwanHolidays';

// 下拉選單選項：將 R 和 公 放在最前面方便預班
const SHIFT_OPTIONS = ['', 'R', '公', 'D', 'E', 'N', 'Fn', 'OFF'];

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
}) {
  // 十字準心高亮狀態：記錄目前滑鼠懸停的 { nurse, day }
  const [hoveredCell, setHoveredCell] = useState({ nurse: null, day: null });
  // 個人聚焦模式狀態
  const [focusedNurse, setFocusedNurse] = useState('');
  const [hideOthersInFocus, setHideOthersInFocus] = useState(false);

  const handleChange = (nurse, day, value) => {
    const updatedSchedule = { ...schedule, [nurse]: [...schedule[nurse]] };
    updatedSchedule[nurse][day] = value;
    setSchedule(updatedSchedule);
  };

  const year = schedule.__meta?.year || new Date().getFullYear();
  const month =
    schedule.__meta?.month !== undefined ? schedule.__meta.month : new Date().getMonth();
  const normalMaxWorkDays = Math.max(0, daysInMonth - (params.minOff || 0));

  const nurseList = Object.keys(schedule).filter((key) => key !== '__meta');
  const fnNurses = nurseList.filter((nurse) => availableShifts['Fn']?.includes(nurse));
  const dNurses = nurseList.filter(
    (nurse) => availableShifts['D']?.includes(nurse) && !fnNurses.includes(nurse)
  );
  const eNurses = nurseList.filter((nurse) => availableShifts['E']?.includes(nurse));
  const nNurses = nurseList.filter((nurse) => availableShifts['N']?.includes(nurse));

  // 計算每天「全院預假 (R)」總人數，用於單日預假上限防呆
  const dailyRCounts = Array.from({ length: daysInMonth }, (_, day) => {
    return nurseList.reduce((count, nurse) => {
      return schedule[nurse]?.[day] === 'R' ? count + 1 : count;
    }, 0);
  });

  // 計算每天是星期幾、是否為週末或台灣國定假日（紅字）
  const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
  const dayMetaList = Array.from({ length: daysInMonth }, (_, i) => {
    const date = new Date(year, month, i + 1);
    const dayOfWeek = date.getDay(); // 0=日, 6=六
    const holidayName = getNationalHolidayName(year, month, i);
    const redDay = isRedDay(year, month, i);
    return {
      dayNum: i + 1,
      weekLabel: weekDays[dayOfWeek],
      holidayName,
      isRedDay: redDay,
    };
  });

  // 取得特殊身分 Tag 顯示資訊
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

  const renderNurseRows = (nursesToRender) => {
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
      // 特殊身分（半職 / UN）不適用一般人的 minOff 休假不足警告，改檢查是否超過上班天數上限
      const isWorkCapExceeded = tagInfo && workDays > tagInfo.maxWorkDays;
      const isOffDayShortage = !tagInfo?.maxWorkDays || tagInfo.maxWorkDays === Infinity
        ? offDays < params.minOff
        : isWorkCapExceeded;

      const consecutiveRanges = getOverlappingRanges(shifts, params.maxConsecutive);

      const isRowHovered = hoveredCell.nurse === nurse;
      const isFocusedTarget = focusedNurse === nurse;
      const isDimmed = focusedNurse && !isFocusedTarget && !hideOthersInFocus;
      const zebraClass = rowIdx % 2 === 1 ? 'zebra-even-row' : 'zebra-odd-row';

      return (
        <tr
          key={nurse}
          className={`${zebraClass} ${isRowHovered ? 'crosshair-row-active' : ''} ${
            isFocusedTarget ? 'focused-nurse-row' : ''
          } ${isDimmed ? 'dimmed-nurse-row' : ''}`}
        >
          <td
            className={`nurse-name-cell sticky-col-left ${
              isRowHovered ? 'crosshair-header-active' : ''
            }`}
            title={`${nurse}｜上班 ${workDays} 天 / 休假 ${offDays} 天 / 預假(R) ${personalRCount} 天${
              tagInfo ? `｜${tagInfo.title}` : ''
            }`}
          >
            <div className="nurse-name-wrapper">
              <span>{nurse}</span>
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
            const isOver = consecutiveRanges.some((range) => i >= range.start && i <= range.end);

            // 檢查班別銜接是否合法 (N不能接D/E/Fn, E不能接D, Fn不能接D)
            const prevShift = i > 0 ? shifts[i - 1] : null;
            const isInvalidSequence =
              (prevShift === 'N' && (s === 'D' || s === 'E' || s === 'Fn')) ||
              (prevShift === 'E' && s === 'D') ||
              (prevShift === 'Fn' && s === 'D');

            const isPrefilled = userPrefills[nurse]?.[i] && userPrefills[nurse]?.[i] !== '';
            const dayMeta = dayMetaList[i];
            const isColHovered = hoveredCell.day === i;
            const isExactTarget = isRowHovered && isColHovered;

            // 檢查 ND 或 UN 是否在「紅字日」誤排上班
            const isRedDayViolation = tagInfo?.noRedDayWork && dayMeta?.isRedDay && isWorkShift;

            // 檢查此格 'R' 是否違反「個人預假上限」或「單日全院預假上限」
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

            let cellTooltip = undefined;
            if (isRedDayViolation) {
              cellTooltip = `⚠️ 違規提醒：${nurse} 具有 [${tagInfo.text}] 屬性（見紅就休），${
                dayMeta.holidayName ? `當日為「${dayMeta.holidayName}」` : '當日為週末紅字'
              }不應排班！`;
            } else if (isCellROver) {
              cellTooltip = `⚠️ 預假(R)超標警告！個人已休 ${personalRCount}/${leaveLimits.maxPersonalR} 天，當日全院預假 ${dailyRCounts[i]}/${leaveLimits.maxDailyR} 人`;
            }

            return (
              <td
                key={i}
                className={cellClassName.trim()}
                onMouseEnter={() => setHoveredCell({ nurse, day: i })}
                onMouseLeave={() => setHoveredCell({ nurse: null, day: null })}
                title={cellTooltip}
              >
                <select value={s || ''} onChange={(e) => handleChange(nurse, i, e.target.value)}>
                  {SHIFT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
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

  // 渲染「每日預假(R)總人數」統計列
  const renderDailyRRow = () => {
    return (
      <tr className="sum-row r-summary-row">
        <td className="sticky-col-left" title={`單日全院預假上限：${leaveLimits.maxDailyR} 人`}>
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
            <i className="legend-box holiday-sample"></i>週末/國定假日(2025-2027)
          </span>
          <span className="legend-item">
            <i className="legend-box prefilled-sample"></i>預填班別
          </span>
          <span className="legend-item">
            <i className="legend-box shortage-sample"></i>人力/休假不足、連上超時或紅字違規
          </span>
          <span className="legend-item">
            <i className="legend-box sequence-sample"></i>班別銜接違規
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
            {renderNurseRows(dNurses)}
            {renderNurseRows(fnNurses)}
            {renderTotalRow('D')}
            {renderTotalRow('Fn')}
          </tbody>

          <tbody>
            <tr className="spacer-row">
              <td colSpan={daysInMonth + 2}></td>
            </tr>
          </tbody>

          <tbody>
            {renderNurseRows(eNurses)}
            {renderTotalRow('E')}
          </tbody>

          <tbody>
            <tr className="spacer-row">
              <td colSpan={daysInMonth + 2}></td>
            </tr>
          </tbody>

          <tbody>
            {renderNurseRows(nNurses)}
            {renderTotalRow('N')}
            {renderDailyRRow()}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default ScheduleTable;
