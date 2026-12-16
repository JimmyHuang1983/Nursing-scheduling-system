import React, { useState } from 'react';

// 班別設定與對應色彩標記
const SHIFT_CONFIG = [
  { key: 'D', label: 'D 班 (日班)', color: '#0284c7', bg: '#e0f2fe' },
  { key: 'Fn', label: 'Fn 班 (功能班)', color: '#0d9488', bg: '#ccfbf1' },
  { key: 'E', label: 'E 班 (小夜)', color: '#7c3aed', bg: '#ede9fe' },
  { key: 'N', label: 'N 班 (大夜)', color: '#dc2626', bg: '#fee2e2' },
];

function InputPanel({
  nurseNames,
  setNurseNames,
  availableShifts,
  setAvailableShifts,
  onConfirm,
  setParams,
  onSaveTemplate,
  onLoadTemplate,
  templateStatus,
}) {
  // 目前選中要「批次指派」的目標班別 (例如 'D', 'E', 'N', 'Fn' 或 null)
  const [activeTargetShift, setActiveTargetShift] = useState(null);
  // 目前開啟懸浮/點擊微選單的護理師姓名
  const [hoveredNurse, setHoveredNurse] = useState(null);

  // 將逗號分隔的字串拆解為乾淨的人名陣列
  const allNames = (nurseNames || '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);

  // 切換某位護理師的某個班別資格
  const toggleNurseShift = (shiftKey, name) => {
    const currentList = new Set(availableShifts[shiftKey] || []);
    if (currentList.has(name)) {
      currentList.delete(name);
    } else {
      currentList.add(name);
    }
    setAvailableShifts((prev) => ({
      ...prev,
      [shiftKey]: Array.from(currentList),
    }));
  };

  // 從特定班別中移除護理師
  const removeNurseFromShift = (shiftKey, name) => {
    const currentList = (availableShifts[shiftKey] || []).filter((n) => n !== name);
    setAvailableShifts((prev) => ({
      ...prev,
      [shiftKey]: currentList,
    }));
  };

  // 點擊上方人力池的護理師標籤
  const handlePoolBadgeClick = (name) => {
    if (activeTargetShift) {
      // 批次指派模式：直接切換該員在目標班別的資格
      toggleNurseShift(activeTargetShift, name);
    } else {
      // 一般模式：展開/收合該員的快速班別微選單
      setHoveredNurse((prev) => (prev === name ? null : name));
    }
  };

  // 取得某位護理師目前具備的所有班別陣列
  const getNurseAssignedShifts = (name) => {
    return SHIFT_CONFIG.filter((s) => availableShifts[s.key]?.includes(name));
  };

  // 載入 DEMO 範例資料
  const handleDemo = () => {
    const demoNames =
      '艾美麗,陳心怡,林佳蓉,黃詩涵,吳靜宜,許雅婷,王文君,蔡佩玲,曾惠敏,李宗翰,張建宏,劉俊傑,高明志,方文山,周杰倫,王力宏,林俊傑,陳奕迅,張學友,劉德華,郭富城,黎明';
    setNurseNames(demoNames);
    setAvailableShifts({
      D: ['艾美麗', '陳心怡', '林佳蓉', '黃詩涵', '吳靜宜', '許雅婷', '王文君', '蔡佩玲', '曾惠敏'],
      Fn: ['李宗翰', '張建宏'],
      E: ['劉俊傑', '高明志', '方文山', '周杰倫', '王力宏', '林俊傑'],
      N: ['陳奕迅', '張學友', '劉德華', '郭富城', '黎明'],
    });
    if (setParams) {
      setParams((prev) => ({ ...prev, D: 6, E: 4, N: 4, Fn: 1, minOff: 8, maxConsecutive: 5 }));
    }
  };

  return (
    <div className="input-panel v8-input-panel">
      {/* 頂部：名單輸入與雲端範本按鈕 */}
      <div className="nurse-input-header-row">
        <div className="nurse-input-section">
          <label className="nurse-input-label">
            <strong>1. 輸入參與排班人員名單</strong>（用英文逗號 <code>,</code> 分隔，共 {allNames.length} 人）：
          </label>
          <textarea
            value={nurseNames || ''}
            onChange={(e) => setNurseNames(e.target.value)}
            rows={2}
            placeholder="例如：艾美麗,陳心怡,林佳蓉..."
            className="nurse-textarea"
          />
        </div>

        {/* 雲端儲存/載入設定檔區塊 */}
        <div className="template-actions-box">
          <span className="template-box-title">☁️ 雲端名單設定檔</span>
          <div className="template-btn-group">
            <button
              type="button"
              onClick={onSaveTemplate}
              className="btn-cloud-save"
              title="將目前名單、班別資格與人力需求存至雲端"
            >
              儲存目前設定
            </button>
            <button
              type="button"
              onClick={onLoadTemplate}
              className="btn-cloud-load"
              title="從雲端載入上次儲存的名單與班別設定"
            >
              載入上次設定
            </button>
          </div>
          {templateStatus && <div className="template-status-msg">{templateStatus}</div>}
        </div>
      </div>

      {/* 中間：總人力 Pool 標籤區 */}
      <div className="nurse-pool-section">
        <div className="pool-header">
          <strong>2. 總人力 Pool（快速指派區）</strong>
          <span className="pool-hint">
            {activeTargetShift
              ? `⚡ 批次模式已開啟：目前正指派【${activeTargetShift} 班】，請直接點擊下方人名加入/移除（再點一次班別框可結束）`
              : '💡 提示：滑鼠移過或點擊人名可勾選班別；或先點選下方「班別框框」進行連續點名批次指派！'}
          </span>
        </div>

        {allNames.length === 0 ? (
          <div className="empty-pool-placeholder">請先在上方輸入護理師姓名，或點擊下方 DEMO 按鈕載入範例名單</div>
        ) : (
          <div className="nurse-pool-badges">
            {allNames.map((name) => {
              const assigned = getNurseAssignedShifts(name);
              const isTargetActive = activeTargetShift && availableShifts[activeTargetShift]?.includes(name);
              const isUnassigned = assigned.length === 0;

              return (
                <div
                  key={name}
                  className={`pool-badge-wrapper ${hoveredNurse === name ? 'menu-open' : ''}`}
                  onMouseEnter={() => !activeTargetShift && setHoveredNurse(name)}
                  onMouseLeave={() => !activeTargetShift && setHoveredNurse(null)}
                >
                  <button
                    type="button"
                    onClick={() => handlePoolBadgeClick(name)}
                    className={`pool-nurse-badge ${isTargetActive ? 'target-selected' : ''} ${
                      isUnassigned ? 'unassigned-badge' : ''
                    }`}
                  >
                    <span className="badge-name">{name}</span>
                    <span className="badge-dots">
                      {assigned.map((s) => (
                        <span
                          key={s.key}
                          className="mini-shift-dot"
                          style={{ backgroundColor: s.color }}
                          title={s.label}
                        >
                          {s.key}
                        </span>
                      ))}
                    </span>
                  </button>

                  {/* 懸浮/點擊微選單 (非批次模式下顯示) */}
                  {!activeTargetShift && hoveredNurse === name && (
                    <div className="floating-shift-menu">
                      <div className="floating-menu-title">{name} 可上班別：</div>
                      <div className="floating-menu-options">
                        {SHIFT_CONFIG.map((s) => {
                          const checked = availableShifts[s.key]?.includes(name);
                          return (
                            <button
                              key={s.key}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleNurseShift(s.key, name);
                              }}
                              className={`floating-shift-btn ${checked ? 'active' : ''}`}
                              style={checked ? { backgroundColor: s.color, borderColor: s.color, color: '#fff' } : {}}
                            >
                              {checked ? '✓ ' : '+ '}
                              {s.key}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 下方：各班別資格容器 (支援點擊開啟批次指派) */}
      <div className="shift-buckets-grid">
        {SHIFT_CONFIG.map((shift) => {
          const members = availableShifts[shift.key] || [];
          const isSelectedBucket = activeTargetShift === shift.key;

          return (
            <div
              key={shift.key}
              onClick={() => setActiveTargetShift((prev) => (prev === shift.key ? null : shift.key))}
              className={`shift-bucket-card ${isSelectedBucket ? 'bucket-active' : ''}`}
              style={{ borderTop: `4px solid ${shift.color}` }}
            >
              <div className="bucket-header">
                <strong style={{ color: shift.color }}>{shift.label}</strong>
                <span className="bucket-count">{members.length} 人</span>
              </div>
              <div className="bucket-subhint">
                {isSelectedBucket ? '🟢 點擊上方人名加入此班' : '點擊此框開啟批次點名'}
              </div>
              <div className="bucket-members-list" onClick={(e) => e.stopPropagation()}>
                {members.length === 0 ? (
                  <span className="bucket-empty-text">尚未指派人員</span>
                ) : (
                  members.map((member) => (
                    <span key={member} className="bucket-member-chip">
                      {member}
                      <button
                        type="button"
                        className="chip-remove-btn"
                        onClick={() => removeNurseFromShift(shift.key, member)}
                        title={`從 ${shift.key} 班移除 ${member}`}
                      >
                        &times;
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 底部操作按鈕 */}
      <div className="panel-actions">
        <button type="button" onClick={onConfirm} className="btn-primary-confirm">
          確認人員與班別（產生預班表）
        </button>
        <button
          type="button"
          onClick={handleDemo}
          className="demo-button"
          title="自動輸入預設demo人員名單"
        >
          載入 DEMO 範例
        </button>
      </div>
    </div>
  );
}

export default InputPanel;