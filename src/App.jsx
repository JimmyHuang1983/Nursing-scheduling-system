import React, { useState, useEffect } from 'react';
// 引入 Firebase 相關服務
import { auth, db } from './firebase';
import { onAuthStateChanged, signOut, getRedirectResult } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

// 引入我們的所有頁面元件
import InputPanel from './components/InputPanel';
import ScheduleTable from './components/ScheduleTable';
import SignIn from './components/SignIn';
import autoGenerateSchedule from './utils/autoGenerateSchedule';
import './styles.css';

// --- 通用 Modal 元件 ---
const Modal = ({ title, children, onClose }) => (
  <div className="modal-overlay">
    <div className="modal-content">
      <button onClick={onClose} className="modal-close-button">&times;</button>
      <h2>{title}</h2>
      {children}
    </div>
  </div>
);

// 將排班 App 核心功能獨立成一個元件
function NurseScheduleApp({ user }) {
  const [nurseNames, setNurseNames] = useState('');
  const [availableShifts, setAvailableShifts] = useState({ D: [], E: [], N: [], Fn: [] });
  // v8.1 新增：護理師特殊排班身分 Tag { [name]: { type: 'ND' | 'HALF' | 'UN', maxWorkDays?: number } }
  const [nurseTags, setNurseTags] = useState({});

  const [schedule, setSchedule] = useState({
    __meta: { year: new Date().getFullYear(), month: new Date().getMonth() },
  });
  const [daysInMonth, setDaysInMonth] = useState(31);
  const [generated, setGenerated] = useState(false);
  const [mutualSupport, setMutualSupport] = useState(false);
  const [userPrefills, setUserPrefills] = useState({});

  const [params, setParams] = useState({
    D: 6,
    E: 4,
    N: 4,
    Fn: 1,
    minOff: 8,
    maxConsecutive: 5,
  });

  // --- v8.0 阿長公告區與預假(R)限制設定 ---
  const [announcement, setAnnouncement] = useState(
    '本月請於 20 號前完成預班，特殊情況請先與護理長溝通。'
  );
  const [leaveLimits, setLeaveLimits] = useState({
    maxPersonalR: 3, // 每人每月預假(R)上限
    maxDailyR: 2, // 單日全院預假(R)上限
  });

  // --- 雲端範本儲存狀態提示 ---
  const [templateStatus, setTemplateStatus] = useState('');

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [modalContent, setModalContent] = useState(null);

  useEffect(() => {
    if (schedule.__meta) {
      const { year, month } = schedule.__meta;
      const newDays = new Date(year, month + 1, 0).getDate();
      setDaysInMonth(newDays);
    }
  }, [schedule]);

  useEffect(() => {
    if (isDarkMode) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  }, [isDarkMode]);

  // --- 儲存設定檔至 Firebase Firestore (含 nurseTags) ---
  const handleSaveTemplate = async () => {
    if (!user) return;
    setTemplateStatus('儲存中...');
    try {
      const templateRef = doc(db, 'userTemplates', user.uid);
      await setDoc(templateRef, {
        nurseNames,
        availableShifts,
        nurseTags,
        params,
        announcement,
        leaveLimits,
        mutualSupport,
        updatedAt: serverTimestamp(),
      });
      setTemplateStatus('✅ 已成功儲存至雲端！');
      setTimeout(() => setTemplateStatus(''), 3500);
    } catch (error) {
      console.error('儲存雲端設定失敗:', error);
      setTemplateStatus('❌ 儲存失敗，請檢查網路或權限');
    }
  };

  // --- 從 Firebase Firestore 載入設定檔 (含 nurseTags) ---
  const handleLoadTemplate = async () => {
    if (!user) return;
    setTemplateStatus('載入中...');
    try {
      const templateRef = doc(db, 'userTemplates', user.uid);
      const snap = await getDoc(templateRef);
      if (snap.exists()) {
        const data = snap.data();
        if (data.nurseNames !== undefined) setNurseNames(data.nurseNames);
        if (data.availableShifts) setAvailableShifts(data.availableShifts);
        if (data.nurseTags) setNurseTags(data.nurseTags);
        if (data.params) setParams(data.params);
        if (data.announcement !== undefined) setAnnouncement(data.announcement);
        if (data.leaveLimits) setLeaveLimits(data.leaveLimits);
        if (data.mutualSupport !== undefined) setMutualSupport(data.mutualSupport);
        setTemplateStatus('✅ 已載入上次儲存的設定！');
      } else {
        setTemplateStatus('ℹ️ 尚無雲端儲存紀錄');
      }
      setTimeout(() => setTemplateStatus(''), 3500);
    } catch (error) {
      console.error('載入雲端設定失敗:', error);
      setTemplateStatus('❌ 載入失敗，請稍後再試');
    }
  };

  const handleConfirm = () => {
    const names = (nurseNames || '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    const initialSchedule = { __meta: schedule.__meta };
    names.forEach((name) => {
      initialSchedule[name] = Array(daysInMonth).fill('');
    });
    setSchedule(initialSchedule);
    setUserPrefills({});
    setGenerated(true);
  };

  const handleGenerate = () => {
    setUserPrefills(JSON.parse(JSON.stringify(schedule)));
    const newSchedule = autoGenerateSchedule(
      schedule,
      availableShifts,
      daysInMonth,
      params,
      mutualSupport,
      nurseTags
    );
    setSchedule(newSchedule);
  };

  const handleDateChange = (year, month) => {
    const newDays = new Date(year, month + 1, 0).getDate();
    setDaysInMonth(newDays);
    setSchedule((prev) => ({ ...prev, __meta: { year, month } }));
  };

  const handleExportToExcel = () => {
    if (typeof window.XLSX === 'undefined') {
      setTemplateStatus('⚠️ Excel 匯出函式庫載入中，請稍後再試。');
      setTimeout(() => setTemplateStatus(''), 3000);
      return;
    }
    const nurseList = Object.keys(schedule).filter((key) => key !== '__meta');
    const data = [];
    const header = ['護理師', '特殊身分'];
    for (let i = 1; i <= daysInMonth; i++) {
      header.push(String(i));
    }
    header.push('休假');
    data.push(header);
    nurseList.forEach((nurse) => {
      const offDays = schedule[nurse].filter(
        (s) => s === 'OFF' || s === 'R' || s === '公'
      ).length;
      const tag = nurseTags[nurse];
      let tagLabel = '';
      if (tag?.type === 'ND') tagLabel = 'ND';
      else if (tag?.type === 'HALF') tagLabel = '半';
      else if (tag?.type === 'UN') tagLabel = `UN(${tag.maxWorkDays ?? 10}天)`;

      const row = [nurse, tagLabel, ...schedule[nurse], offDays];
      data.push(row);
    });
    const ws = window.XLSX.utils.aoa_to_sheet(data);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, '班表');
    window.XLSX.writeFile(wb, '護理班表.xlsx');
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

  const isShiftSequenceValid = (sch, nurse, day, newShift) => {
    if (['OFF', 'R', '公', ''].includes(newShift)) return true;
    if (day > 0) {
      const prevShift = sch[nurse][day - 1];
      if (prevShift === 'N' && (newShift === 'D' || newShift === 'E' || newShift === 'Fn'))
        return false;
      if (prevShift === 'E' && newShift === 'D') return false;
      if (prevShift === 'Fn' && newShift === 'D') return false;
    }
    if (day < daysInMonth - 1) {
      const nextShift = sch[nurse][day + 1];
      if (newShift === 'N' && (nextShift === 'D' || nextShift === 'E' || nextShift === 'Fn'))
        return false;
    }
    return true;
  };

  const checkConsecutive = (sch, nurse, day, newShift) => {
    const tempSch = JSON.parse(JSON.stringify(sch));
    tempSch[nurse][day] = newShift;
    let max = 0;
    let current = 0;
    for (let i = 0; i < daysInMonth; i++) {
      if (['D', 'E', 'N', 'Fn'].includes(tempSch[nurse][i])) {
        current++;
      } else {
        max = Math.max(max, current);
        current = 0;
      }
    }
    max = Math.max(max, current);
    return max <= params.maxConsecutive;
  };

  const runOptimizationSwap = (currentSchedule) => {
    const nurseList = Object.keys(currentSchedule).filter((k) => k !== '__meta');
    // 排除半職與 UN 人員參與夜班交換
    const regularList = nurseList.filter(
      (n) => nurseTags[n]?.type !== 'HALF' && nurseTags[n]?.type !== 'UN'
    );
    const eNurses = regularList.filter((nurse) => availableShifts['E']?.includes(nurse));
    const nNurses = regularList.filter((nurse) => availableShifts['N']?.includes(nurse));

    if (eNurses.length < 2 || nNurses.length === 0) return null;

    const currentCounts = getShiftCounts(currentSchedule, regularList);
    const donors = eNurses
      .filter((n) => (currentCounts[n]?.off || 0) > params.minOff)
      .sort((a, b) => (currentCounts[b]?.off || 0) - (currentCounts[a]?.off || 0));
    const recipients = nNurses.sort(
      (a, b) => (currentCounts[a]?.off || 0) - (currentCounts[b]?.off || 0)
    );

    if (donors.length === 0 || recipients.length === 0) return null;

    const recipient = recipients[0];
    for (const donor of donors) {
      if ((currentCounts[donor]?.off || 0) <= (currentCounts[recipient]?.off || 0)) continue;
      for (let day = 0; day < daysInMonth; day++) {
        if (currentSchedule[donor]?.[day] === 'OFF') {
          const intermediaries = eNurses.filter(
            (n) =>
              n !== donor &&
              currentSchedule[n]?.[day] === 'E' &&
              (day + 1 < daysInMonth ? currentSchedule[n]?.[day + 1] === 'OFF' : true)
          );
          for (const intermediary of intermediaries) {
            if (currentSchedule[recipient]?.[day] === 'N') {
              const newSchedule = JSON.parse(JSON.stringify(currentSchedule));
              newSchedule[donor][day] = 'E';
              newSchedule[intermediary][day] = 'N';
              newSchedule[recipient][day] = 'OFF';

              if (
                checkConsecutive(newSchedule, donor, day, 'E') &&
                isShiftSequenceValid(newSchedule, donor, day, 'E') &&
                checkConsecutive(newSchedule, intermediary, day, 'N') &&
                isShiftSequenceValid(newSchedule, intermediary, day, 'N') &&
                isShiftSequenceValid(newSchedule, recipient, day, 'OFF')
              ) {
                return { newSchedule, donor, intermediary, recipient };
              }
            }
          }
        }
      }
    }
    return null;
  };

  const handleSingleOptimization = () => {
    const result = runOptimizationSwap(schedule);
    if (result) {
      setSchedule(result.newSchedule);
      setTemplateStatus(
        `✅ 優化成功：${result.donor}上班，${result.intermediary}支援大夜，${result.recipient}休假。`
      );
      setTimeout(() => setTemplateStatus(''), 4000);
    } else {
      setTemplateStatus('ℹ️ 找不到可優化的班別交換機會。');
      setTimeout(() => setTemplateStatus(''), 3000);
    }
  };

  const handleAutoOptimization = () => {
    const nurseList = Object.keys(schedule).filter((k) => k !== '__meta');
    let tempSchedule = JSON.parse(JSON.stringify(schedule));
    let successfulSwaps = 0;

    const eNurses = nurseList.filter((nurse) => availableShifts['E']?.includes(nurse));
    const nNurses = nurseList.filter((nurse) => availableShifts['N']?.includes(nurse));

    const initialCounts = getShiftCounts(tempSchedule, nurseList);
    const eShiftSurplus = eNurses.reduce(
      (sum, nurse) => sum + Math.max(0, (initialCounts[nurse]?.off || 0) - params.minOff),
      0
    );
    const nShiftDeficit = nNurses.reduce(
      (sum, nurse) => sum + Math.max(0, params.minOff - (initialCounts[nurse]?.off || 0)),
      0
    );

    const loopsToRun = Math.floor(Math.min(eShiftSurplus, nShiftDeficit));

    if (loopsToRun <= 0) {
      setTemplateStatus('ℹ️ 目前小夜與大夜班的休假天數已達平衡或無多餘休假可調動。');
      setTimeout(() => setTemplateStatus(''), 3000);
      return;
    }

    for (let i = 0; i < loopsToRun; i++) {
      const result = runOptimizationSwap(tempSchedule);
      if (result) {
        tempSchedule = result.newSchedule;
        successfulSwaps++;
      } else {
        break;
      }
    }

    setSchedule(tempSchedule);
    setTemplateStatus(`✅ 一鍵優化完成！總共執行了 ${successfulSwaps} 次班別交換。`);
    setTimeout(() => setTemplateStatus(''), 4000);
  };

  const handleLogout = () => {
    signOut(auth);
  };

  const renderModalContent = () => {
    switch (modalContent) {
      case 'guide':
        return (
          <Modal title="使用說明" onClose={() => setModalContent(null)}>
            <ul>
              <li>
                <strong>步驟一：公告與條件設定</strong> - 在畫面頂端設定阿長公告、預假(R)上限，以及每日各班別人力需求與應休天數。
              </li>
              <li>
                <strong>步驟二：建立人力 Pool 與特殊身分</strong> - 滑鼠移過或點擊人名標籤，除了可勾選班別外，還可設定特殊排班屬性：
                <ul>
                  <li>
                    <strong>ND（見紅就休）</strong>：週六、週日及 2025～2027 台灣國定假日強制休假。
                  </li>
                  <li>
                    <strong>半（半職人員）</strong>：本月最多僅排「應上班天數的一半」。
                  </li>
                  <li>
                    <strong>UN（非假日＋自訂天數）</strong>：見紅就休，且可自訂本月最多上班天數。
                  </li>
                </ul>
              </li>
              <li>
                <strong>步驟三：雲端儲存設定</strong> - 可隨時點擊「儲存目前設定」，下次登入直接一鍵載入。
              </li>
              <li>
                <strong>步驟四：確認與預班</strong> - 按下「確認人員與班別」，產生空白班表後可手動預排休假（R）或「公」假（超額時系統會自動亮燈提醒）。
              </li>
              <li>
                <strong>步驟五：AI 產生與優化班表</strong> - 點擊「產生班表」後，可使用「一鍵優化夜班」平衡小夜與大夜休假，最後「匯出至Excel」。
              </li>
            </ul>
          </Modal>
        );
      case 'history':
        return (
          <Modal title="版本歷史紀錄" onClose={() => setModalContent(null)}>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '14px' }}>
              {`AI 護理排班系統 - 版本歷史紀錄

### v8.1 (當前版本)
- 新增人力 Pool 特殊排班屬性 Tag：「ND (見紅就休)」、「半 (半職)」、「UN (見紅休＋自訂上班天數)」
- 內建 2025～2027 年台灣國定假日資料庫（元旦、春節、228、清明、勞動節、端午、中秋、國慶等）
- 表格表頭自動標示國定假日與週末紅字，並新增紅字違規與上班天數超標防呆警示
- 雲端儲存/載入與 Excel 匯出完整支援特殊排班屬性

### v8.0
- 全新「混合模式人力 Pool」，支援人名標籤微選單與連續點名批次指派
- 新增「阿長排班公告區」與「預假(R)上限防呆機制」
- 新增 Firebase 雲端儲存與載入設定檔功能
- 排班表格升級「雙向凍結窗格」、「十字準心高亮」及「個人聚焦模式」

### v7.1
- 新增漢堡設定選單、Fn 班後不能接 D 班規則與星期列

### v7.0 
- 新增「一鍵優化夜班」與預填班別 Highlight 功能`}
            </pre>
          </Modal>
        );
      case 'about':
        return (
          <Modal title="關於本系統" onClose={() => setModalContent(null)}>
            <p>AI 護理排班系統 v8.1</p>
            <p>開發者： JimmyHuang1983</p>
          </Modal>
        );
      default:
        return null;
    }
  };

  return (
    <div>
      {renderModalContent()}
      <div className="header-bar">
        <div
          className="hamburger-container"
          onMouseEnter={() => setIsMenuOpen(true)}
          onMouseLeave={() => setIsMenuOpen(false)}
        >
          <button className="hamburger-menu">&#9776;</button>
          {isMenuOpen && (
            <div className="side-menu">
              <ul>
                <li>
                  <div className="menu-item">
                    <span>深色模式</span>
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={isDarkMode}
                        onChange={() => setIsDarkMode(!isDarkMode)}
                      />
                      <span className="slider"></span>
                    </label>
                  </div>
                </li>
                <li>
                  <button
                    className="menu-item-button"
                    onClick={() => {
                      setModalContent('guide');
                      setIsMenuOpen(false);
                    }}
                  >
                    使用說明
                  </button>
                </li>
                <li>
                  <button
                    className="menu-item-button"
                    onClick={() => {
                      setModalContent('history');
                      setIsMenuOpen(false);
                    }}
                  >
                    版本歷史
                  </button>
                </li>
                <li>
                  <a
                    href="mailto:jay198377@gmail.com?subject=AI護理排班系統 問題回報/功能建議"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="menu-item-link"
                  >
                    問題回報 / 功能建議
                  </a>
                </li>
                <li>
                  <button
                    className="menu-item-button"
                    onClick={() => {
                      setModalContent('about');
                      setIsMenuOpen(false);
                    }}
                  >
                    關於
                  </button>
                </li>
              </ul>
            </div>
          )}
        </div>
        <h1>
          AI 護理排班系統
          <span className="version-tag">v8.1</span>
        </h1>
        <div className="user-info">
          <span>歡迎, {user.displayName || user.email}</span>
          <button onClick={handleLogout}>登出</button>
        </div>
      </div>

      <div className="main-content">
        {/* 阿長排班公告與預假限制設定區 */}
        <div className="announcement-panel">
          <div className="announcement-text-area">
            <label htmlFor="head-nurse-announcement">
              <strong>📢 護理長排班公告與注意事項：</strong>
            </label>
            <textarea
              id="head-nurse-announcement"
              rows={2}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="請輸入本月排班規則、禁休日期或重要提醒..."
            />
          </div>
          <div className="leave-limits-box">
            <strong>🛡️ 預假 (R) 防呆上限設定：</strong>
            <div className="limit-inputs">
              <label>
                每人每月預假上限：
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={leaveLimits.maxPersonalR}
                  onChange={(e) =>
                    setLeaveLimits({
                      ...leaveLimits,
                      maxPersonalR: parseInt(e.target.value) || 0,
                    })
                  }
                />
                天
              </label>
              <label>
                單日全院預假上限：
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={leaveLimits.maxDailyR}
                  onChange={(e) =>
                    setLeaveLimits({
                      ...leaveLimits,
                      maxDailyR: parseInt(e.target.value) || 0,
                    })
                  }
                />
                人
              </label>
            </div>
          </div>
        </div>

        <div className="inputs">
          <label>
            月份選擇:
            <input
              type="month"
              defaultValue={`${schedule.__meta.year}-${String(
                schedule.__meta.month + 1
              ).padStart(2, '0')}`}
              onChange={(e) =>
                handleDateChange(
                  parseInt(e.target.value.split('-')[0]),
                  parseInt(e.target.value.split('-')[1]) - 1
                )
              }
            />
          </label>
          <br />
          <label>
            各班每日人數需求： D:
            <input
              type="number"
              value={params.D}
              onChange={(e) => setParams({ ...params, D: parseInt(e.target.value) || 0 })}
            />
            E:
            <input
              type="number"
              value={params.E}
              onChange={(e) => setParams({ ...params, E: parseInt(e.target.value) || 0 })}
            />
            N:
            <input
              type="number"
              value={params.N}
              onChange={(e) => setParams({ ...params, N: parseInt(e.target.value) || 0 })}
            />
            Fn:
            <input
              type="number"
              value={params.Fn}
              onChange={(e) => setParams({ ...params, Fn: parseInt(e.target.value) || 0 })}
            />
          </label>
          <br />
          <label>
            每人本月應休天數：
            <input
              type="number"
              value={params.minOff}
              onChange={(e) => setParams({ ...params, minOff: parseInt(e.target.value) || 0 })}
            />
          </label>
          <label>
            最多連上天數：
            <input
              type="number"
              value={params.maxConsecutive}
              onChange={(e) =>
                setParams({ ...params, maxConsecutive: parseInt(e.target.value) || 0 })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={mutualSupport}
              onChange={(e) => setMutualSupport(e.target.checked)}
            />
            夜班人力互相支援
          </label>
        </div>

        <InputPanel
          nurseNames={nurseNames}
          setNurseNames={setNurseNames}
          availableShifts={availableShifts}
          setAvailableShifts={setAvailableShifts}
          nurseTags={nurseTags}
          setNurseTags={setNurseTags}
          onConfirm={handleConfirm}
          setParams={setParams}
          onSaveTemplate={handleSaveTemplate}
          onLoadTemplate={handleLoadTemplate}
          templateStatus={templateStatus}
        />

        {generated && (
          <div className="actions-panel">
            <button onClick={handleGenerate}>產生班表</button>
            <button onClick={handleSingleOptimization} className="optimize-button">
              夜班人力支援優化 (單次)
            </button>
            <button onClick={handleAutoOptimization} className="auto-optimize-button">
              一鍵優化夜班
            </button>
            <button onClick={handleExportToExcel}>匯出至Excel</button>
          </div>
        )}

        {generated && (
          <ScheduleTable
            schedule={schedule}
            setSchedule={setSchedule}
            daysInMonth={daysInMonth}
            availableShifts={availableShifts}
            params={params}
            userPrefills={userPrefills}
            leaveLimits={leaveLimits}
            nurseTags={nurseTags}
          />
        )}
      </div>
    </div>
  );
}

// 登入頁面
function AuthPage() {
  return (
    <div>
      <h1 style={{ marginBottom: '40px', textAlign: 'center' }}>AI 護理排班系統</h1>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            width: '400px',
            padding: '30px',
            border: '1px solid #ddd',
            borderRadius: '8px',
            backgroundColor: '#f9f9f9',
            boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
          }}
        >
          <SignIn />
        </div>
      </div>
    </div>
  );
}

// 試用期結束時顯示的頁面
const TrialExpiredPage = ({ user }) => (
  <div style={{ textAlign: 'center', marginTop: '50px', padding: '20px' }}>
    <h1>試用期已結束</h1>
    <p>感謝您的試用！ {user.email}</p>
    <p>
      如需繼續使用，請聯繫管理員(jay198377@gmail.com)以開通您的帳號, 信件主旨
      "AI護理排班系統續用申請"。
    </p>
    <button onClick={() => signOut(auth)}>登出</button>
  </div>
);

// 最外層的主 App 元件
function App() {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [welcomeMsg, setWelcomeMsg] = useState('');

  useEffect(() => {
    getRedirectResult(auth).catch((error) => console.error('Redirect Result 處理失敗', error));
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const userRef = doc(db, 'users', currentUser.uid);
        const docSnap = await getDoc(userRef);
        if (docSnap.exists()) {
          setUserProfile(docSnap.data());
        } else {
          setWelcomeMsg(
            `Hi, ${currentUser.displayName || currentUser.email}！歡迎加入！您已獲得一個月的完整功能試用期。`
          );
          const newProfile = {
            email: currentUser.email,
            role: 'user',
            trialStartedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          const newDocSnap = await getDoc(userRef);
          setUserProfile(newDocSnap.data());
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', marginTop: '50px', fontSize: '1.2em' }}>載入中...</div>
    );
  }

  const renderContent = () => {
    if (user && userProfile) {
      if (userProfile.role === 'admin') {
        return <NurseScheduleApp user={user} />;
      }
      if (userProfile.trialStartedAt?.toDate) {
        const trialStartDate = userProfile.trialStartedAt.toDate();
        const trialEndDate = new Date(trialStartDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        if (new Date() < trialEndDate) {
          return <NurseScheduleApp user={user} />;
        } else {
          return <TrialExpiredPage user={user} />;
        }
      }
      return (
        <div style={{ textAlign: 'center', marginTop: '50px', fontSize: '1.2em' }}>
          正在驗證使用者權限...
        </div>
      );
    } else if (user && !userProfile) {
      return (
        <div style={{ textAlign: 'center', marginTop: '50px', fontSize: '1.2em' }}>
          正在讀取使用者資料...
        </div>
      );
    } else {
      return <AuthPage />;
    }
  };

  return (
    <div className="App">
      {welcomeMsg && (
        <div
          style={{
            backgroundColor: '#dcfce7',
            color: '#166534',
            padding: '10px 20px',
            textAlign: 'center',
            fontWeight: '500',
          }}
        >
          {welcomeMsg}
          <button
            onClick={() => setWelcomeMsg('')}
            style={{
              marginLeft: '12px',
              padding: '2px 8px',
              fontSize: '0.85em',
              backgroundColor: '#166534',
            }}
          >
            關閉
          </button>
        </div>
      )}
      {renderContent()}
    </div>
  );
}

export default App;
