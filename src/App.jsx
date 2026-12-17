import React, { useState, useEffect, useMemo } from 'react';
import { auth, db } from './firebase';
import { onAuthStateChanged, signOut, getRedirectResult } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  collection,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';

import InputPanel from './components/InputPanel';
import ScheduleTable from './components/ScheduleTable';
import SignIn from './components/SignIn';
import autoGenerateSchedule from './utils/autoGenerateSchedule';
import './styles.css';

// 取得本地 YYYY-MM-DD 日期字串
const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// --- 通用 Modal 元件（支援點擊框框外部關閉） ---
const Modal = ({ title, children, onClose }) => (
  <div className="modal-overlay" onClick={onClose}>
    <div className="modal-content" onClick={(e) => e.stopPropagation()}>
      <button onClick={onClose} className="modal-close-button" title="關閉視窗">
        &times;
      </button>
      <h2>{title}</h2>
      {children}
    </div>
  </div>
);

// --- 管理員專屬：單日登入統計面板 ---
const AdminStatsModal = ({ onClose }) => {
  const [loadingStats, setLoadingStats] = useState(true);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const [allUsersData, setAllUsersData] = useState([]);
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [statsError, setStatsError] = useState('');

  useEffect(() => {
    const fetchUserStats = async () => {
      setLoadingStats(true);
      setStatsError('');
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const allUsers = [];
        usersSnap.forEach((docSnap) => {
          const data = docSnap.data();
          const activeTimestamp = data.lastLoginAt || data.trialStartedAt || null;
          const timeMillis = activeTimestamp?.toMillis ? activeTimestamp.toMillis() : 0;
          let dateStr = '';
          if (timeMillis) {
            const dt = new Date(timeMillis);
            const y = dt.getFullYear();
            const m = String(dt.getMonth() + 1).padStart(2, '0');
            const d = String(dt.getDate()).padStart(2, '0');
            dateStr = `${y}-${m}-${d}`;
          }

          allUsers.push({
            uid: docSnap.id,
            email: data.email || '(無 Email)',
            displayName: data.displayName || '',
            role: data.role || 'user',
            timeMillis,
            dateStr,
            formattedTime: timeMillis
              ? new Date(timeMillis).toLocaleString('zh-TW', {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '尚無時間紀錄',
          });
        });

        setTotalAccounts(allUsers.length);
        allUsers.sort((a, b) => b.timeMillis - a.timeMillis);
        setAllUsersData(allUsers);
      } catch (err) {
        console.error('讀取使用者統計失敗:', err);
        setStatsError(
          '無法讀取使用者清單（請確認 Firestore 安全性規則允許 admin 讀取 users 集合）。'
        );
      } finally {
        setLoadingStats(false);
      }
    };

    fetchUserStats();
  }, []);

  // 篩選出所選單日的所有登入紀錄
  const dailyLogins = useMemo(() => {
    return allUsersData.filter((u) => u.dateStr === selectedDate);
  }, [allUsersData, selectedDate]);

  return (
    <Modal title="📊 管理員後台：帳號登入統計" onClose={onClose}>
      {loadingStats ? (
        <div style={{ textAlign: 'center', padding: '20px' }}>正在載入雲端統計資料...</div>
      ) : statsError ? (
        <div
          style={{
            color: '#dc2626',
            padding: '12px',
            backgroundColor: '#fef2f2',
            borderRadius: '6px',
          }}
        >
          {statsError}
        </div>
      ) : (
        <div className="admin-stats-container">
          <div className="admin-kpi-card">
            <span className="admin-kpi-label">累積登入過的不重複帳號總數</span>
            <span className="admin-kpi-value">{totalAccounts} 位</span>
          </div>

          <div className="admin-date-filter-row">
            <label htmlFor="stats-date-picker">
              <strong>📅 查詢單日登入紀錄：</strong>
            </label>
            <input
              id="stats-date-picker"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <span className="daily-count-pill">當日共 {dailyLogins.length} 筆</span>
          </div>

          {dailyLogins.length === 0 ? (
            <p style={{ color: '#64748b', textAlign: 'center', padding: '16px 0' }}>
              {selectedDate} 當日尚無登入紀錄。
            </p>
          ) : (
            <div className="admin-table-wrapper">
              <table className="admin-logins-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>使用者帳號 / 名稱</th>
                    <th>身分</th>
                    <th>最近登入時間</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyLogins.map((u, idx) => (
                    <tr key={u.uid}>
                      <td>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{u.email}</div>
                        {u.displayName && (
                          <div style={{ fontSize: '0.82em', color: '#64748b' }}>
                            {u.displayName}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`role-badge ${
                            u.role === 'admin' ? 'role-admin' : 'role-user'
                          }`}
                        >
                          {u.role === 'admin' ? '管理員' : '一般/試用'}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.88em', whiteSpace: 'nowrap' }}>
                        {u.formattedTime}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

// --- 人員與帳號對應表 (Mapping Table) Modal ---
const MappingTableModal = ({
  mappingList,
  isAdmin,
  currentUserEmail,
  onSaveMapping,
  onClose,
}) => {
  const [localList, setLocalList] = useState(mappingList || []);
  const [newEmpId, setNewEmpId] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  const handleAddRow = () => {
    const trimmedEmpId = newEmpId.trim();
    const trimmedName = newName.trim();
    const trimmedEmail = newEmail.trim().toLowerCase();
    if (!trimmedName || !trimmedEmail) return;
    setLocalList((prev) => [
      ...prev.filter(
        (item) => item.name !== trimmedName && item.email.toLowerCase() !== trimmedEmail
      ),
      { empId: trimmedEmpId, name: trimmedName, email: trimmedEmail },
    ]);
    setNewEmpId('');
    setNewName('');
    setNewEmail('');
  };

  const handleRemoveRow = (index, targetItem) => {
    if (!window.confirm(`確定要刪除「${targetItem.name} (${targetItem.email})」的對應紀錄嗎？`)) {
      return;
    }
    setLocalList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleBulkImport = () => {
    if (!bulkText.trim()) return;
    const lines = bulkText.split(/\r?\n/);
    const imported = [];
    lines.forEach((line) => {
      const parts = line.split(/[,\t]/).map((s) => s.trim());
      // 支援 3 欄：員編,姓名,Email  或 2 欄：姓名,Email
      if (parts.length >= 3 && parts[1] && parts[2]) {
        imported.push({ empId: parts[0], name: parts[1], email: parts[2].toLowerCase() });
      } else if (parts.length === 2 && parts[0] && parts[1]) {
        imported.push({ empId: '', name: parts[0], email: parts[1].toLowerCase() });
      }
    });
    if (imported.length > 0) {
      const mapByEmail = new Map();
      localList.forEach((item) => mapByEmail.set(item.email.toLowerCase(), item));
      imported.forEach((item) => mapByEmail.set(item.email.toLowerCase(), item));
      setLocalList(Array.from(mapByEmail.values()));
      setBulkText('');
      setSaveMsg(`✅ 已匯入 ${imported.length} 筆資料（請記得按下方儲存）`);
    }
  };

  const handleSaveAll = async () => {
    if (!window.confirm('確定要將目前的人員帳號對應表儲存並覆蓋雲端資料嗎？')) {
      return;
    }
    setSaveMsg('儲存中...');
    const ok = await onSaveMapping(localList);
    if (ok) {
      setSaveMsg('✅ 已成功更新並儲存至雲端！');
      setTimeout(() => setSaveMsg(''), 3000);
    } else {
      setSaveMsg('❌ 儲存失敗，請確認網路或 Firestore 權限');
    }
  };

  return (
    <Modal title="👥 人員與帳號對應表 (Mapping Table)" onClose={onClose}>
      <p style={{ fontSize: '0.9em', color: '#64748b', marginTop: '-6px' }}>
        {isAdmin
          ? '管理員可在此維護「護理師姓名 ↔ Google Email」對應關係。在此名單內的成員將享永久免試用期限制，且登入時系統僅允許修改自己的列。'
          : '以下為目前系統記錄的帳號對應關係，請確認您的登入帳號是否正確對應到您的姓名。'}
      </p>

      {saveMsg && (
        <div className="template-status-msg" style={{ marginBottom: '10px' }}>
          {saveMsg}
        </div>
      )}

      <div className="admin-table-wrapper" style={{ maxHeight: '280px', overflowY: 'auto' }}>
        <table className="admin-logins-table">
          <thead>
            <tr>
              <th style={{ width: '90px' }}>員編</th>
              <th>護理師姓名</th>
              <th>Google 帳號 (Email)</th>
              {isAdmin && <th style={{ width: '64px' }}>操作</th>}
            </tr>
          </thead>
          <tbody>
            {localList.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 4 : 3} style={{ textAlign: 'center', color: '#94a3b8' }}>
                  尚無對應資料
                </td>
              </tr>
            ) : (
              localList.map((item, idx) => {
                const isSelf =
                  currentUserEmail &&
                  item.email.toLowerCase() === currentUserEmail.toLowerCase();
                return (
                  <tr
                    key={`${item.name}-${item.email}`}
                    className={isSelf ? 'self-mapping-row' : ''}
                  >
                    <td>{item.empId || '-'}</td>
                    <td>
                      <strong>{item.name}</strong>
                      {isSelf && <span className="self-badge">我</span>}
                    </td>
                    <td className="mapping-email-cell">{item.email}</td>
                    {isAdmin && (
                      <td>
                        <button
                          type="button"
                          className="btn-mapping-del"
                          onClick={() => handleRemoveRow(idx, item)}
                        >
                          刪除
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {isAdmin && (
        <div className="mapping-admin-controls">
          <div className="mapping-add-row">
            <input
              type="text"
              placeholder="員編 (例: N001)"
              value={newEmpId}
              onChange={(e) => setNewEmpId(e.target.value)}
              style={{ flex: '0 1 110px' }}
            />
            <input
              type="text"
              placeholder="姓名 (例: 艾美麗)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              type="email"
              placeholder="Email (例: mary@gmail.com)"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <button type="button" onClick={handleAddRow}>
              新增一筆
            </button>
          </div>

          <div className="mapping-bulk-box">
            <label style={{ fontSize: '0.85em', fontWeight: 600 }}>
              批次貼上匯入（每行一筆，格式：<code>員編,姓名,Email</code> 或從 Excel 複製三欄貼上）：
            </label>
            <textarea
              rows={3}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'N001,艾美麗,mary@gmail.com\nN002,陳心怡,cindy@gmail.com'}
            />
            <input
              type="email"
              placeholder="Email (例: mary@gmail.com)"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <button type="button" onClick={handleAddRow}>
              新增一筆
            </button>
          </div>

          <div className="mapping-bulk-box">
            <label style={{ fontSize: '0.85em', fontWeight: 600 }}>
              批次貼上匯入（每行一筆，格式：<code>姓名,Email</code> 或從 Excel 複製兩欄貼上）：
            </label>
            <textarea
              rows={3}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'艾美麗,mary@gmail.com\n陳心怡,cindy@gmail.com'}
            />
            <div className="mapping-bulk-actions">
              <button type="button" className="btn-cloud-load" onClick={handleBulkImport}>
                匯入至上方清單
              </button>
              <button type="button" className="btn-cloud-save" onClick={handleSaveAll}>
                💾 儲存對應表至雲端
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};

// --- 排班主元件 ---
function NurseScheduleApp({ user, userProfile }) {
  const isRealAdmin = userProfile?.role === 'admin';
  const [simulatedNurseName, setSimulatedNurseName] = useState(null);
  const isAdmin = isRealAdmin && simulatedNurseName === null;

  const [nurseNames, setNurseNames] = useState('');
  const [availableShifts, setAvailableShifts] = useState({ D: [], E: [], N: [], Fn: [] });
  const [nurseTags, setNurseTags] = useState({});

  const [schedule, setSchedule] = useState({
    __meta: { year: new Date().getFullYear(), month: new Date().getMonth() },
  });
  const [daysInMonth, setDaysInMonth] = useState(31);
  const [generated, setGenerated] = useState(false);
  const [mutualSupport, setMutualSupport] = useState(false);
  const [userPrefills, setUserPrefills] = useState({});
  const [conflictOverrides, setConflictOverrides] = useState({});

  const [params, setParams] = useState({
    D: 6,
    E: 4,
    N: 4,
    Fn: 0,
    minOff: 8,
    maxConsecutive: 5,
  });

  const [announcement, setAnnouncement] = useState(
    '本月請於 20 號前完成預班，特殊情況請先與護理長溝通。'
  );
  const [leaveLimits, setLeaveLimits] = useState({
    maxPersonalR: 3,
    maxDailyR: 2,
  });

  const [showFn, setShowFn] = useState(false);
  const [preScheduleOpen, setPreScheduleOpen] = useState(true);
  const [preScheduleDeadline, setPreScheduleDeadline] = useState('');
  const [mappingList, setMappingList] = useState([]);

  const [templateStatus, setTemplateStatus] = useState('');
  const [memberSaveStatus, setMemberSaveStatus] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [modalContent, setModalContent] = useState(null);

  const currentMonthKey = `${schedule.__meta.year}-${String(
    schedule.__meta.month + 1
  ).padStart(2, '0')}`;

  const allNurseList = useMemo(() => {
    const fromSchedule = Object.keys(schedule).filter((k) => k !== '__meta');
    const fromInput = (nurseNames || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return Array.from(new Set([...fromSchedule, ...fromInput]));
  }, [schedule, nurseNames]);

  const currentUserNurseName = useMemo(() => {
    if (isRealAdmin && simulatedNurseName !== null) {
      return simulatedNurseName === '__UNBOUND__' ? null : simulatedNurseName;
    }
    if (!user?.email) return null;
    const found = mappingList.find(
      (item) => item.email.toLowerCase() === user.email.toLowerCase()
    );
    return found ? found.name : null;
  }, [isRealAdmin, simulatedNurseName, user, mappingList]);

  const isPreScheduleLocked = useMemo(() => {
    if (isAdmin) return false;
    if (!preScheduleOpen) return true;
    if (preScheduleDeadline) {
      const deadlineTime = new Date(preScheduleDeadline).getTime();
      if (!isNaN(deadlineTime) && Date.now() > deadlineTime) {
        return true;
      }
    }
    return false;
  }, [isAdmin, preScheduleOpen, preScheduleDeadline]);

  useEffect(() => {
    if (schedule.__meta) {
      const { year, month } = schedule.__meta;
      setDaysInMonth(new Date(year, month + 1, 0).getDate());
    }
  }, [schedule]);

  useEffect(() => {
    if (isDarkMode) document.body.classList.add('dark-mode');
    else document.body.classList.remove('dark-mode');
  }, [isDarkMode]);

  useEffect(() => {
    const loadSharedData = async () => {
      try {
        const globalSnap = await getDoc(doc(db, 'sharedSettings', 'global'));
        if (globalSnap.exists()) {
          const g = globalSnap.data();
          if (g.announcement !== undefined) setAnnouncement(g.announcement);
          if (g.leaveLimits) setLeaveLimits(g.leaveLimits);
          if (g.params) setParams(g.params);
          if (g.mutualSupport !== undefined) setMutualSupport(g.mutualSupport);
          if (g.showFn !== undefined) setShowFn(g.showFn);
          if (g.preScheduleOpen !== undefined) setPreScheduleOpen(g.preScheduleOpen);
          if (g.preScheduleDeadline !== undefined) setPreScheduleDeadline(g.preScheduleDeadline);
          if (g.nurseNames !== undefined) setNurseNames(g.nurseNames);
          if (g.availableShifts) setAvailableShifts(g.availableShifts);
          if (g.nurseTags) setNurseTags(g.nurseTags);
        }

        const mappingSnap = await getDoc(doc(db, 'sharedSettings', 'mappingTable'));
        if (mappingSnap.exists() && Array.isArray(mappingSnap.data().list)) {
          setMappingList(mappingSnap.data().list);
        }
      } catch (err) {
        console.warn('讀取共享設定失敗:', err);
      }
    };
    loadSharedData();
  }, []);

  useEffect(() => {
    const docRef = doc(db, 'monthlySchedules', currentMonthKey);
    const unsubscribe = onSnapshot(
      docRef,
      (schSnap) => {
        if (schSnap.exists()) {
          const data = schSnap.data();
          if (data.schedule) {
            setSchedule((prev) => ({
              ...data.schedule,
              __meta: prev.__meta || { year: schedule.__meta.year, month: schedule.__meta.month },
            }));
            setGenerated(true);
          }
          if (data.conflictOverrides) setConflictOverrides(data.conflictOverrides);
          if (data.userPrefills) setUserPrefills(data.userPrefills);
        }
      },
      (err) => {
        console.warn('即時監聽當月共享班表失敗:', err);
      }
    );
    return () => unsubscribe();
  }, [currentMonthKey]);

  const saveGlobalSettings = async (overrides = {}) => {
    if (!isRealAdmin) return;
    try {
      await setDoc(
        doc(db, 'sharedSettings', 'global'),
        {
          nurseNames,
          availableShifts,
          nurseTags,
          params,
          announcement,
          leaveLimits,
          mutualSupport,
          showFn,
          preScheduleOpen,
          preScheduleDeadline,
          updatedAt: serverTimestamp(),
          ...overrides,
        },
        { merge: true }
      );
    } catch (err) {
      console.error('儲存共享設定失敗:', err);
    }
  };

  const saveMonthlySchedule = async (nextSchedule, nextOverrides, nextPrefills) => {
    try {
      const cleanSchedule = { ...nextSchedule };
      delete cleanSchedule.__meta;
      await setDoc(
        doc(db, 'monthlySchedules', currentMonthKey),
        {
          schedule: cleanSchedule,
          conflictOverrides: nextOverrides ?? conflictOverrides,
          userPrefills: nextPrefills ?? userPrefills,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.error('儲存當月共享班表失敗:', err);
    }
  };

  // Member 單列安全寫入（避免多人同時存檔時互相覆蓋）
  const saveMemberRowOnly = async (nurseName, rowData) => {
    try {
      const docRef = doc(db, 'monthlySchedules', currentMonthKey);
      await updateDoc(docRef, {
        [`schedule.${nurseName}`]: rowData,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (err) {
      console.warn('單列更新失敗，嘗試 merge 寫入:', err);
      try {
        await setDoc(
          doc(db, 'monthlySchedules', currentMonthKey),
          {
            schedule: { [nurseName]: rowData },
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return true;
      } catch (fallbackErr) {
        console.error('儲存個人預班失敗:', fallbackErr);
        return false;
      }
    }
  };

  const handleMemberSaveButton = async () => {
    if (!currentUserNurseName || !schedule[currentUserNurseName]) return;
    setMemberSaveStatus('儲存中...');
    const ok = await saveMemberRowOnly(currentUserNurseName, schedule[currentUserNurseName]);
    if (ok) {
      setMemberSaveStatus(`✅ 已成功儲存您（${currentUserNurseName}）的預班紀錄！`);
      setTimeout(() => setMemberSaveStatus(''), 4000);
    } else {
      setMemberSaveStatus('❌ 儲存失敗，請檢查網路連線後重試');
    }
  };

  const handleSaveMappingTable = async (newList) => {
    if (!isRealAdmin) return false;
    try {
      await setDoc(doc(db, 'sharedSettings', 'mappingTable'), {
        list: newList,
        updatedAt: serverTimestamp(),
      });
      setMappingList(newList);
      return true;
    } catch (err) {
      console.error('儲存 Mapping Table 失敗:', err);
      return false;
    }
  };

  const handleSaveTemplate = async () => {
    if (!user) return;
    if (!window.confirm('確定要將目前的人員名單、班別資格與排班設定儲存至雲端嗎？')) {
      return;
    }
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
        showFn,
        preScheduleOpen,
        preScheduleDeadline,
        updatedAt: serverTimestamp(),
      });
      if (isRealAdmin) {
        await saveGlobalSettings();
      }
      setTemplateStatus('✅ 已成功儲存並同步至雲端！');
      setTimeout(() => setTemplateStatus(''), 3500);
    } catch (error) {
      console.error('儲存雲端設定失敗:', error);
      setTemplateStatus('❌ 儲存失敗，請檢查網路或權限');
    }
  };

  const handleLoadTemplate = async () => {
    if (!user) return;
    if (!window.confirm('載入上次設定將會覆蓋目前畫面上的名單與參數，確定要繼續嗎？')) {
      return;
    }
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
        if (data.showFn !== undefined) setShowFn(data.showFn);
        if (data.preScheduleOpen !== undefined) setPreScheduleOpen(data.preScheduleOpen);
        if (data.preScheduleDeadline !== undefined) setPreScheduleDeadline(data.preScheduleDeadline);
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

  const handleCellChange = (nurse, day, newValue) => {
    const oldValue = schedule[nurse]?.[day] || '';
    const updatedRow = [...schedule[nurse]];
    updatedRow[day] = newValue;
    const updatedSchedule = { ...schedule, [nurse]: updatedRow };

    const nextOverrides = JSON.parse(JSON.stringify(conflictOverrides));
    if (isAdmin) {
      if (oldValue === 'R' && ['D', 'E', 'N', 'Fn'].includes(newValue)) {
        if (!nextOverrides[nurse]) nextOverrides[nurse] = {};
        nextOverrides[nurse][day] = 'R';
      } else if (newValue === 'R' || newValue === '') {
        if (nextOverrides[nurse]?.[day]) {
          delete nextOverrides[nurse][day];
          if (Object.keys(nextOverrides[nurse]).length === 0) {
            delete nextOverrides[nurse];
          }
        }
      }
    }

    setSchedule(updatedSchedule);
    setConflictOverrides(nextOverrides);
    if (isAdmin) {
      saveMonthlySchedule(updatedSchedule, nextOverrides, userPrefills);
    } else if (currentUserNurseName === nurse) {
      saveMemberRowOnly(nurse, updatedRow);
    }
  };

  const handleConfirm = async () => {
    if (!isAdmin) return;
    if (generated) {
      if (!window.confirm('重新產生空白預班表將會清空本月目前的班表內容，確定要重置嗎？')) {
        return;
      }
    }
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
    setConflictOverrides({});
    setGenerated(true);
    if (isRealAdmin) {
      await saveGlobalSettings();
      await saveMonthlySchedule(initialSchedule, {}, {});
    }
  };

  const handleGenerate = async () => {
    const nextPrefills = JSON.parse(JSON.stringify(schedule));
    setUserPrefills(nextPrefills);
    const newSchedule = autoGenerateSchedule(
      schedule,
      availableShifts,
      daysInMonth,
      params,
      mutualSupport,
      nurseTags,
      { showFn, conflictOverrides }
    );
    setSchedule(newSchedule);
    if (isRealAdmin) {
      await saveMonthlySchedule(newSchedule, conflictOverrides, nextPrefills);
    }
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
    const header = ['員編', '護理師', '特殊身分'];
    for (let i = 1; i <= daysInMonth; i++) {
      header.push(String(i));
    }
    header.push('休假');
    data.push(header);
    nurseList.forEach((nurse) => {
      const empId = mappingList.find((m) => m.name === nurse)?.empId || '';
      const offDays = schedule[nurse].filter(
        (s) => s === 'OFF' || s === 'R' || s === '公'
      ).length;
      const tag = nurseTags[nurse];
      let tagLabel = '';
      if (tag?.type === 'ND') tagLabel = 'ND';
      else if (tag?.type === 'HALF') tagLabel = '半';
      else if (tag?.type === 'UN') tagLabel = `UN(${tag.maxWorkDays ?? 10}天)`;

      const row = [empId, nurse, tagLabel, ...schedule[nurse], offDays];
      data.push(row);
    });
    const ws = window.XLSX.utils.aoa_to_sheet(data);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, '班表');
    window.XLSX.writeFile(wb, `護理班表_${currentMonthKey}.xlsx`);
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

  const isProtectedForSwap = (sch, nurse, day) => {
    if (sch[nurse]?.[day] === 'R' || sch[nurse]?.[day] === '公') return true;
    if (conflictOverrides?.[nurse]?.[day]) return true;
    return false;
  };

  const runOptimizationSwap = (currentSchedule) => {
    const nurseList = Object.keys(currentSchedule).filter((k) => k !== '__meta');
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
        if (isProtectedForSwap(currentSchedule, donor, day)) continue;
        if (isProtectedForSwap(currentSchedule, recipient, day)) continue;

        if (currentSchedule[donor]?.[day] === 'OFF') {
          const intermediaries = eNurses.filter(
            (n) =>
              n !== donor &&
              !isProtectedForSwap(currentSchedule, n, day) &&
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

  const handleSingleOptimization = async () => {
    const result = runOptimizationSwap(schedule);
    if (result) {
      setSchedule(result.newSchedule);
      await saveMonthlySchedule(result.newSchedule, conflictOverrides, userPrefills);
      setTemplateStatus(
        `✅ 優化成功：${result.donor}上班，${result.intermediary}支援大夜，${result.recipient}休假。`
      );
      setTimeout(() => setTemplateStatus(''), 4000);
    } else {
      setTemplateStatus('ℹ️ 找不到可優化的班別交換機會。');
      setTimeout(() => setTemplateStatus(''), 3000);
    }
  };

  const handleAutoOptimization = async () => {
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
    await saveMonthlySchedule(tempSchedule, conflictOverrides, userPrefills);
    setTemplateStatus(`✅ 一鍵優化完成！總共執行了 ${successfulSwaps} 次班別交換。`);
    setTimeout(() => setTemplateStatus(''), 4000);
  };

  const handleTogglePreSchedule = async () => {
    const nextVal = !preScheduleOpen;
    setPreScheduleOpen(nextVal);
    await saveGlobalSettings({ preScheduleOpen: nextVal });
  };

  const handleDeadlineChange = async (val) => {
    setPreScheduleDeadline(val);
    await saveGlobalSettings({ preScheduleDeadline: val });
  };

  const handleToggleShowFn = async () => {
    const nextVal = !showFn;
    setShowFn(nextVal);
    if (isRealAdmin) {
      await saveGlobalSettings({ showFn: nextVal });
    }
  };

  const handleLogout = () => {
    if (window.confirm('確定要登出系統嗎？')) {
      signOut(auth);
    }
  };

  const renderModalContent = () => {
    switch (modalContent) {
      case 'adminStats':
        return <AdminStatsModal onClose={() => setModalContent(null)} />;
      case 'mappingTable':
        return (
          <MappingTableModal
            mappingList={mappingList}
            isAdmin={isAdmin}
            currentUserEmail={user.email}
            onSaveMapping={handleSaveMappingTable}
            onClose={() => setModalContent(null)}
          />
        );
      case 'guide':
        return (
          <Modal title="使用說明" onClose={() => setModalContent(null)}>
            <ul>
              <li>
                <strong>Admin（護理長）</strong>：可編輯公告、預假上限、各班人數需求、管理人員對應表、開關「開放預班」與「顯示 Fn 班」，以及執行 AI 排班與夜班優化。
              </li>
              <li>
                <strong>Member（單位護理師）</strong>：只要帳號在「人員帳號對應表」白名單內，即享<strong>永久免試用期限制</strong>；於預班開放期間內僅能填寫自己那一列的預假 (<code>R</code> / <code>公</code>)。
              </li>
              <li>
                <strong>衝突調整標記</strong>：當 Admin 將 Member 的預假 <code>R</code> 手動改為 <code>D / E / N</code> 時，該格會出現橘色角標，且 AI 產生班表與夜班優化時會自動鎖定保護，絕不覆蓋。
              </li>
              <li>
                <strong>關閉視窗技巧</strong>：所有彈出視窗除了右上角 <code>×</code> 外，點擊視窗外灰色區域即可快速關閉。
              </li>
            </ul>
          </Modal>
        );
      case 'history':
        return (
          <Modal title="版本歷史紀錄" onClose={() => setModalContent(null)}>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '14px' }}>
              {`AI 護理排班系統 - 版本歷史紀錄

### v9.3 (當前版本)
- 升級當月班表為 Firestore onSnapshot 即時同步（多人同時預班免重新整理）
- Member 改用單列安全寫入（updateDoc），避免同時存檔互相覆蓋
- 新增 Member 專屬「💾 儲存並送出我的預班」按鈕與明確引導提示
- 鎖死 handleConfirm 僅限 Admin 操作
- 修正滑鼠懸停姓名欄「白字配白底」問題，並放大左側姓名與 Tag 字體

### v9.2
- 新增白名單機制：在 Mapping Table (人員帳號對應表) 內的成員永久免 30 天試用期限制
- 更新未授權/逾期提示訊息，明確告知 Email 不在白名單內並引導聯繫護理長協助

### v9.1
- 所有 Modal 視窗支援點擊外部空白處自動關閉
- 儲存、刪除、重置預班表與登出等動作新增二次確認提示窗 (Confirm)
- 全面優化手機端 RWD 排版與觸控體驗
- 新增管理員工程模式「模擬 Member 視角」
- 登入帳號統計升級為「查詢單日所有登入資料」

### v9.0
- 新增 Admin / Member 權限控管、開放預班開關與截止時間、Fn 班開關、Mapping Table 與 R 衝突覆寫保護標記`}
            </pre>
          </Modal>
        );
      case 'about':
        return (
          <Modal title="關於本系統" onClose={() => setModalContent(null)}>
            <p>AI 護理排班系統 v9.3</p>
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

      {isRealAdmin && simulatedNurseName !== null && (
        <div className="simulation-banner">
          <span>
            🧪 <strong>工程模擬模式</strong>：您目前正以{' '}
            <strong>
              {simulatedNurseName === '__UNBOUND__'
                ? '未綁定帳號的 Member'
                : `Member「${simulatedNurseName}」`}
            </strong>{' '}
            的視角檢視網頁
          </span>
          <button
            type="button"
            className="btn-exit-sim"
            onClick={() => setSimulatedNurseName(null)}
          >
            切回管理員視角
          </button>
        </div>
      )}

      <div className="header-bar">
        <div className="hamburger-container">
          <button
            type="button"
            className="hamburger-menu"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label="開啟選單"
          >
            &#9776;
          </button>
          {isMenuOpen && (
            <>
              <div className="menu-backdrop" onClick={() => setIsMenuOpen(false)} />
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
                    <div className="menu-item">
                      <span>顯示 Fn 班</span>
                      <label className="toggle-switch">
                        <input
                          type="checkbox"
                          checked={showFn}
                          onChange={handleToggleShowFn}
                        />
                        <span className="slider"></span>
                      </label>
                    </div>
                  </li>

                  {isRealAdmin && (
                    <li className="menu-preschedule-box">
                      <div className="menu-item">
                        <span style={{ fontWeight: 600 }}>開放預班</span>
                        <label className="toggle-switch">
                          <input
                            type="checkbox"
                            checked={preScheduleOpen}
                            onChange={handleTogglePreSchedule}
                          />
                          <span className="slider"></span>
                        </label>
                      </div>
                      {preScheduleOpen && (
                        <div className="menu-deadline-input">
                          <label>
                            截止時間：
                            <input
                              type="datetime-local"
                              value={preScheduleDeadline}
                              onChange={(e) => handleDeadlineChange(e.target.value)}
                            />
                          </label>
                        </div>
                      )}
                    </li>
                  )}

                  {isRealAdmin && (
                    <li className="menu-sim-box">
                      <div className="menu-sim-title">🧪 模擬 Member 視角</div>
                      <select
                        className="menu-sim-select"
                        value={simulatedNurseName ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSimulatedNurseName(val === '' ? null : val);
                          setIsMenuOpen(false);
                        }}
                      >
                        <option value="">-- 正常 Admin 管理員視角 --</option>
                        <option value="__UNBOUND__">未綁定帳號的訪客 (唯讀)</option>
                        {allNurseList.map((name) => (
                          <option key={name} value={name}>
                            模擬：{name}
                          </option>
                        ))}
                      </select>
                    </li>
                  )}

                  <li>
                    <button
                      className="menu-item-button"
                      onClick={() => {
                        setModalContent('mappingTable');
                        setIsMenuOpen(false);
                      }}
                    >
                      👥 人員帳號對應表
                    </button>
                  </li>

                  {isRealAdmin && (
                    <li>
                      <button
                        className="menu-item-button admin-menu-highlight"
                        onClick={() => {
                          setModalContent('adminStats');
                          setIsMenuOpen(false);
                        }}
                      >
                        📊 登入帳號統計 (管理員)
                      </button>
                    </li>
                  )}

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
            </>
          )}
        </div>
        <h1>
          AI 護理排班系統
          <span className="version-tag">v9.3</span>
        </h1>
        <div className="user-info">
          {isAdmin && (
            <button
              type="button"
              className="btn-admin-quick"
              onClick={() => setModalContent('adminStats')}
              title="查看單日登入統計"
            >
              📊 登入統計
            </button>
          )}
          <span className="welcome-text">
            {currentUserNurseName || user.displayName || user.email}
            {isAdmin ? ' (管理員)' : ''}
          </span>
          <button onClick={handleLogout}>登出</button>
        </div>
      </div>

      <div className="main-content">
        {!isAdmin && (
          <div className={`member-status-banner ${isPreScheduleLocked ? 'locked' : 'open'}`}>
            {isPreScheduleLocked ? (
              <>
                🔒 <strong>預班已截止或未開放</strong>，如需異動班別請聯繫護理長（Admin）協助處理。
              </>
            ) : currentUserNurseName ? (
              <>
                ✅ 您目前已登入為 <strong>{currentUserNurseName}</strong>，請點選自己那一列的日期選擇 <code>R</code> 或 <code>公</code>，完成後點擊下方「💾 儲存並送出我的預班」按鈕（系統亦會自動即時同步）。
                {preScheduleDeadline && (
                  <span> 截止時間：{new Date(preScheduleDeadline).toLocaleString('zh-TW')}</span>
                )}
              </>
            ) : (
              <>
                ⚠️ 您的帳號（{user.email}）目前不在單位白名單內，無法編輯預班，請聯繫護理長協助設定。
              </>
            )}
          </div>
        )}

        <div className="announcement-panel">
          <div className="announcement-text-area">
            <label htmlFor="head-nurse-announcement">
              <strong>📢 護理長排班公告與注意事項：</strong>
            </label>
            <textarea
              id="head-nurse-announcement"
              rows={2}
              value={announcement}
              readOnly={!isAdmin}
              disabled={!isAdmin}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="請輸入本月排班規則、禁休日期或重要提醒..."
            />
          </div>
          <div className="leave-limits-box">
            <strong>🛡️ 預假 (R) 上限設定：</strong>
            <div className="limit-inputs">
              <label>
                每人每月預假上限：
                <input
                  type="number"
                  min="0"
                  max="31"
                  disabled={!isAdmin}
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
                單日預假上限：
                <input
                  type="number"
                  min="0"
                  max="50"
                  disabled={!isAdmin}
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
          <div className="inputs-row">
            <label>
              月份選擇:
              <input
                type="month"
                value={`${schedule.__meta.year}-${String(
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
          </div>
          <div className="inputs-row">
            <span className="inputs-group-label">各班每日人數需求：</span>
            <label>
              D:
              <input
                type="number"
                disabled={!isAdmin}
                value={params.D}
                onChange={(e) => setParams({ ...params, D: parseInt(e.target.value) || 0 })}
              />
            </label>
            <label>
              E:
              <input
                type="number"
                disabled={!isAdmin}
                value={params.E}
                onChange={(e) => setParams({ ...params, E: parseInt(e.target.value) || 0 })}
              />
            </label>
            <label>
              N:
              <input
                type="number"
                disabled={!isAdmin}
                value={params.N}
                onChange={(e) => setParams({ ...params, N: parseInt(e.target.value) || 0 })}
              />
            </label>
            {showFn && (
              <label>
                Fn:
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={params.Fn}
                  onChange={(e) => setParams({ ...params, Fn: parseInt(e.target.value) || 0 })}
                />
              </label>
            )}
          </div>
          <div className="inputs-row">
            <label>
              每人本月應休天數：
              <input
                type="number"
                disabled={!isAdmin}
                value={params.minOff}
                onChange={(e) => setParams({ ...params, minOff: parseInt(e.target.value) || 0 })}
              />
            </label>
            <label>
              最多連上天數：
              <input
                type="number"
                disabled={!isAdmin}
                value={params.maxConsecutive}
                onChange={(e) =>
                  setParams({ ...params, maxConsecutive: parseInt(e.target.value) || 0 })
                }
              />
            </label>
            <label className="checkbox-inline-label">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={mutualSupport}
                onChange={(e) => setMutualSupport(e.target.checked)}
              />
              夜班人力互相支援
            </label>
          </div>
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
          showFn={showFn}
          isAdmin={isAdmin}
        />

        {generated && isAdmin && (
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

        {generated && !isAdmin && !isPreScheduleLocked && currentUserNurseName && (
          <div className="actions-panel member-save-panel">
            <button
              type="button"
              className="btn-member-save"
              onClick={handleMemberSaveButton}
            >
              💾 儲存並送出我的預班
            </button>
            {memberSaveStatus && (
              <span className="member-save-status">{memberSaveStatus}</span>
            )}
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
            showFn={showFn}
            isAdmin={isAdmin}
            currentUserNurseName={currentUserNurseName}
            isPreScheduleLocked={isPreScheduleLocked}
            conflictOverrides={conflictOverrides}
            mappingList={mappingList}
            onCellChange={handleCellChange}
          />
        )}
      </div>
    </div>
  );
}

// 登入頁面
function AuthPage() {
  return (
    <div style={{ padding: '20px' }}>
      <h1 style={{ marginBottom: '30px', textAlign: 'center' }}>AI 護理排班系統</h1>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            width: '100%',
            maxWidth: '400px',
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

// 不在白名單內或試用期已結束時顯示的頁面
const NotWhitelistedPage = ({ user }) => (
  <div style={{ textAlign: 'center', marginTop: '60px', padding: '24px' }}>
    <h1 style={{ color: '#dc2626' }}>無法存取系統</h1>
    <p style={{ fontSize: '1.05em', margin: '16px 0' }}>
      您的 Email（<strong>{user.email}</strong>）<strong>不在單位白名單內</strong>，或試用期已結束。
    </p>
    <p style={{ color: '#475569', marginBottom: '24px' }}>
      請找<strong>護理長（管理員）</strong>協助將您的 Email 加入「人員帳號對應表」白名單後，再重新登入使用！
    </p>
    <button onClick={() => signOut(auth)}>登出</button>
  </div>
);

// 最外層的主 App 元件
function App() {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isInWhitelist, setIsInWhitelist] = useState(false);
  const [loading, setLoading] = useState(true);
  const [welcomeMsg, setWelcomeMsg] = useState('');

  useEffect(() => {
    getRedirectResult(auth).catch((error) => console.error('Redirect Result 處理失敗', error));
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        // 1. 讀取使用者資料
        const userRef = doc(db, 'users', currentUser.uid);
        const docSnap = await getDoc(userRef);
        let profileData = null;

        if (docSnap.exists()) {
          try {
            await updateDoc(userRef, {
              lastLoginAt: serverTimestamp(),
              displayName: currentUser.displayName || docSnap.data().displayName || '',
            });
          } catch (updateErr) {
            console.warn('更新最近登入時間失敗:', updateErr);
          }
          profileData = docSnap.data();
          setUserProfile(profileData);
        } else {
          const newProfile = {
            email: currentUser.email,
            displayName: currentUser.displayName || '',
            role: 'user',
            trialStartedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          const newDocSnap = await getDoc(userRef);
          profileData = newDocSnap.data();
          setUserProfile(profileData);
        }

        // 2. 檢查該 Email 是否在 Mapping Table 白名單內
        let whitelisted = false;
        try {
          const mappingSnap = await getDoc(doc(db, 'sharedSettings', 'mappingTable'));
          if (mappingSnap.exists() && Array.isArray(mappingSnap.data().list)) {
            const emailLower = (currentUser.email || '').toLowerCase();
            whitelisted = mappingSnap.data().list.some(
              (item) => (item.email || '').toLowerCase() === emailLower
            );
          }
        } catch (err) {
          console.warn('檢查白名單失敗:', err);
        }
        setIsInWhitelist(whitelisted);

        if (!docSnap.exists() && !whitelisted) {
          setWelcomeMsg(
            `Hi, ${currentUser.displayName || currentUser.email}！歡迎加入！您已獲得一個月的完整功能試用期。`
          );
        }
      } else {
        setUserProfile(null);
        setIsInWhitelist(false);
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
      // 1. 管理員或白名單成員：永久免試用期限制
      if (userProfile.role === 'admin' || isInWhitelist) {
        return <NurseScheduleApp user={user} userProfile={userProfile} />;
      }
      // 2. 非白名單成員：檢查 30 天試用期
      if (userProfile.trialStartedAt?.toDate) {
        const trialStartDate = userProfile.trialStartedAt.toDate();
        const trialEndDate = new Date(trialStartDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        if (new Date() < trialEndDate) {
          return <NurseScheduleApp user={user} userProfile={userProfile} />;
        } else {
          return <NotWhitelistedPage user={user} />;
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
