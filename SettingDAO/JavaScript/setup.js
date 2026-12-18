/* ==========================================================================
   1. 초기화 및 전역 변수 (Initialization & Globals)
   ========================================================================== */
let selectedSetupLogId = null;
let originalSetupLogMemo = "";
let originalSetupLogIssue = "";
let isSetupLogEditMode = false;

/* ==========================================================================
   2. 유틸리티 및 헬퍼 함수 (Utilities & Helpers)
   ========================================================================== */
function formatDateYYMMDD(dateString) {
    if (!dateString) return '-';
    try {
        const parts = dateString.split('-');
        if (parts.length === 3) {
            const year = parts[0].slice(-2);
            return `${year}.${parts[1]}.${parts[2]}`;
        }
        return dateString;
    } catch (e) {
        return dateString;
    }
}

// [공통 함수 폴백]
if (typeof window.isHoliday !== 'function') {
    window.isHoliday = function (date) { return false; };
}
if (typeof window.getHolidayName !== 'function') {
    window.getHolidayName = function (year, month, day) { return null; };
}
if (typeof window.addBusinessDays !== 'function') {
    window.addBusinessDays = function (date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    };
}
if (typeof window.getDragAfterElement !== 'function') {
    window.getDragAfterElement = function (container, y, selector) {
        const draggableElements = [...container.querySelectorAll(selector)];
        return draggableElements.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            return (offset < 0 && offset > closest.offset) ? { offset: offset, element: child } : closest;
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    };
}

// common.js의 checkUnsavedChanges 함수 오버라이드
const _originalCheckUnsavedChanges = window.checkUnsavedChanges;
window.checkUnsavedChanges = function () {
    if (typeof _originalCheckUnsavedChanges === 'function') {
        return _originalCheckUnsavedChanges();
    }
    return true;
};

// 로컬 날짜 포맷팅 함수 (YYYY-MM-DD)
function formatLocalDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// 휴일 체크 및 알림 함수
function checkAndAlertHoliday(input) {
    const dateStr = input.value;
    if (!dateStr) return;

    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);

    if (window.isHoliday(date)) {
        let name = window.getHolidayName(y, m - 1, d);
        const day = date.getDay();

        if (!name) {
            if (day === 0) name = "일요일";
            else if (day === 6) name = "토요일";
            else name = "휴일";
        }

        // 연속된 휴일 기간 계산
        let start = new Date(date);
        let end = new Date(date);

        // 시작일 찾기
        while (true) {
            const prev = new Date(start);
            prev.setDate(prev.getDate() - 1);
            if (window.isHoliday(prev)) {
                start = prev;
            } else {
                break;
            }
        }

        // 종료일 찾기
        while (true) {
            const next = new Date(end);
            next.setDate(next.getDate() + 1);
            if (window.isHoliday(next)) {
                end = next;
            } else {
                break;
            }
        }

        const startStr = formatLocalDate(start);
        const endStr = formatLocalDate(end);

        alert(`선택하신 날짜는 '${name}'입니다.\n휴일 기간: ${startStr} ~ ${endStr}`);
    }
}

// [추가] 모바일 전용 날짜 수정 피커 (네이티브 달력 호출)
function openMobileDatePicker(id, field, currentDate) {
    let input = document.getElementById('mobile-date-picker-input');
    if (!input) {
        input = document.createElement('input');
        input.type = 'date';
        input.id = 'mobile-date-picker-input';
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        input.style.top = '0';
        document.body.appendChild(input);
    }

    input.value = currentDate || '';

    // 날짜 선택 시 데이터 업데이트 및 저장
    input.onchange = function () {
        const newValue = input.value;

        // [수정] DOM 업데이트 및 자동 계산 로직 적용 (데이터 직접 수정 대신 계산 함수 활용)
        const row = document.querySelector(`#setup-detail-body tr[data-id="${id}"]`);
        if (!row) return;

        if (field === 'startDate') {
            const startInput = row.querySelector('.detail-start-date-input');
            if (startInput) {
                startInput.value = newValue;
                // [추가] 모바일 뷰 텍스트 즉시 갱신
                const textDiv = startInput.previousElementSibling;
                if (textDiv && textDiv.classList.contains('date-display-text')) {
                    textDiv.textContent = formatDateYYMMDD(newValue);
                }
            }

            saveSetupDetails('UPDATE_SETUP_DATE', '예정일 수정');
        } else if (field === 'date') {
            const dateInput = row.querySelector('.detail-date-input');
            if (dateInput) {
                dateInput.value = newValue;
                // [추가] 모바일 뷰 텍스트 즉시 갱신
                const textDiv = dateInput.previousElementSibling;
                if (textDiv && textDiv.classList.contains('date-display-text')) {
                    textDiv.textContent = formatDateYYMMDD(newValue);
                }
            }

            const checkbox = row.querySelector('.detail-complete-checkbox');
            if (newValue && checkbox && !checkbox.checked) checkbox.checked = true;

            saveSetupDetails('UPDATE_SETUP_DATE', '완료일 수정');
        }
    };

    try { if ('showPicker' in HTMLInputElement.prototype) input.showPicker(); else input.click(); } catch (e) { input.click(); }
}
window.openMobileDatePicker = openMobileDatePicker;

/* ==========================================================================
   3. 초기화 및 이벤트 리스너 (Initialization & Events)
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
    const initSetup = () => {
        // 1. 모달 열기 버튼 이벤트 연결
        const loadBtn = document.getElementById('btn-load-setup-list');
        if (loadBtn) {
            loadBtn.addEventListener('click', openSetupLoadListModal);
        }

        const loadInfoBtn = document.getElementById('btn-load-setup-info');
        if (loadInfoBtn) {
            loadInfoBtn.addEventListener('click', openSetupLoadInfoModal);
        }

        // 2. 기존 셋업 일지 작업 추가 입력창(폼) 제거
        const oldLogInputRow = document.querySelector('#setup-log-card .log-input-row');
        if (oldLogInputRow) oldLogInputRow.style.display = 'none';

        // 3. 셋업 일지 메모 변경 감지 및 페이지 이탈 방지
        const memoArea = document.getElementById('setup-log-detail-memo');
        const logSaveBtn = document.getElementById('btn-save-setup-log-memo');

        if (memoArea && logSaveBtn) {
            memoArea.addEventListener('input', () => {
                if (memoArea.value !== originalSetupLogMemo) {
                    logSaveBtn.classList.remove('btn-green-sm');
                    logSaveBtn.classList.add('btn-orange-sm');
                } else {
                    logSaveBtn.classList.remove('btn-orange-sm');
                    logSaveBtn.classList.add('btn-green-sm');
                }
            });

            memoArea.addEventListener('click', () => {
                if (selectedSetupLogId === null) {
                    alert('리스트를 먼저 선택해주세요.');
                    memoArea.blur(); // 포커스 해제하여 입력 방지
                }
            });
        }

        // 셋업 이슈 (특이사항) 변경 감지 및 페이지 이탈 방지
        const issueArea = document.getElementById('setup-equip-issue-memo');
        const issueSaveBtn = document.getElementById('btn-save-setup-issue');

        if (issueArea && issueSaveBtn) {
            issueArea.addEventListener('input', () => {
                if (issueArea.value !== originalSetupLogIssue) {
                    issueSaveBtn.classList.remove('btn-green-sm');
                    issueSaveBtn.classList.add('btn-orange-sm');
                } else {
                    issueSaveBtn.classList.remove('btn-orange-sm');
                    issueSaveBtn.classList.add('btn-green-sm');
                }
            });

            issueArea.addEventListener('click', () => {
                if (selectedSetupLogId === null) {
                    alert('리스트를 먼저 선택해주세요.');
                    issueArea.blur(); // 포커스 해제하여 입력 방지
                }
            });
        }

        window.addEventListener('beforeunload', (e) => {
            // 셋업 일지 메모 및 특이사항 변경 확인
            const memoArea = document.getElementById('setup-log-detail-memo');
            const issueArea = document.getElementById('setup-equip-issue-memo');
            const memoChanged = selectedSetupLogId !== null && memoArea && memoArea.value !== originalSetupLogMemo;
            const issueChanged = selectedSetupLogId !== null && issueArea && issueArea.value !== originalSetupLogIssue;
            if (memoChanged || issueChanged) {
                e.preventDefault();
                e.returnValue = '';
            }
        });

        // 4. 셋업 일지 날짜 필터 이벤트
        const filterDateInput = document.getElementById('setup-log-filter-date');
        if (filterDateInput) {
            filterDateInput.addEventListener('input', renderSetupLogList);
        }

        // [삭제] 불필요한 '셋업 기록' 버튼 제거 (작업 등록 버튼만 유지)
        const legacyLogBtn = document.getElementById('btn-open-setup-log-modal');
        if (legacyLogBtn) legacyLogBtn.remove();

        // 6. 셋업 진행 세부사항 리스트 드래그 앤 드롭
        const detailBody = document.getElementById('setup-detail-body');
        if (detailBody) {
            detailBody.addEventListener('dragover', (e) => {
                e.preventDefault();
                const afterElement = getDragAfterElement(detailBody, e.clientY, 'tr:not(.dragging)');
                const draggable = document.querySelector('.dragging');
                if (draggable) {
                    if (afterElement == null) detailBody.appendChild(draggable);
                    else detailBody.insertBefore(draggable, afterElement);
                }
            });
        }

        // 7. 기타 초기화
        setupRightResizer();
        if (typeof window.setupSetupExecStartModal === 'function') window.setupSetupExecStartModal();
        setupSetupLoadListModal();
        setupSetupLoadInfoModal();
        checkSetupCsvImportAuth();

        // [추가] 셋업 이력 버튼 이벤트 연결 (HTML 정적 버튼 사용)
        const ganttHistoryBtn = document.getElementById('btn-gantt-history');
        if (ganttHistoryBtn) {
            ganttHistoryBtn.onclick = () => {
                if (!currentPath.site || !currentPath.equip) {
                    alert('장비를 먼저 선택해주세요.');
                    return;
                }
                if (typeof openSetupHistoryModal === 'function') openSetupHistoryModal(currentPath.site, currentPath.equip);
            };
        }

        // 8. 화면 크기 변경 감지 (모바일/데스크탑 뷰 전환 시)
        let lastWidth = window.innerWidth;
        window.addEventListener('resize', () => {
            const currentWidth = window.innerWidth;
            lastWidth = currentWidth;
        });

        // 9. 셋업 일지 키보드 방향키 이동 리스너 등록
        initSetupLogKeyboardNav();
    };

    if (window.isDataLoaded) {
        initSetup();
    } else {
        window.addEventListener('DataLoaded', initSetup);
    }

});

/* ==========================================================================
   셋업 일지 키보드 방향키 이동 (Keyboard Navigation for Setup Log)
   ========================================================================== */
function initSetupLogKeyboardNav() {
    if (window._setupLogKeyboardNavInitialized) return;
    window._setupLogKeyboardNavInitialized = true;

    document.addEventListener('keydown', (e) => {
        // 위/아래 방향키만 감지
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;

        // 1. 입력 필드 또는 텍스트 영역에 포커스가 있으면 본래 커서 이동/입력 동작 유지
        const activeEl = document.activeElement;
        if (activeEl) {
            const tagName = activeEl.tagName.toUpperCase();
            if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || activeEl.isContentEditable) {
                return;
            }
        }

        // 2. 모달이 열려 있는 상태거나 셋업 일지 편집 모드인 경우 무시
        if (typeof isSetupLogEditMode !== 'undefined' && isSetupLogEditMode) return;

        const openModal = document.querySelector('.modal[style*="display: flex"], .modal[style*="display: block"], .modal.show, .modal.active, .modal-overlay[style*="display: flex"], .modal-overlay[style*="display: block"]');
        if (openModal) {
            const style = window.getComputedStyle(openModal);
            if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
                return;
            }
        }

        // 3. 셋업 일지 테이블 본문 확인
        const tbody = document.getElementById('setup-log-body');
        if (!tbody) return;

        // 4. 화면에 노출되어 있는 일지 행 목록 조회
        const rows = Array.from(tbody.querySelectorAll('tr[data-id]')).filter(row => {
            return row.offsetParent !== null && window.getComputedStyle(row).display !== 'none';
        });
        if (rows.length === 0) return;

        // 5. 현재 선택된 행의 인덱스 탐색
        let currentIndex = -1;
        if (selectedSetupLogId !== null && selectedSetupLogId !== undefined) {
            currentIndex = rows.findIndex(row => row.getAttribute('data-id') == selectedSetupLogId);
        }
        if (currentIndex === -1) {
            currentIndex = rows.findIndex(row => row.classList.contains('active-log'));
        }

        // 특정 항목을 클릭(선택)하지 않은 상태라면 리스트를 넘기지 않음
        if (currentIndex === -1) return;

        let targetIndex = -1;
        if (e.key === 'ArrowUp') {
            if (currentIndex > 0) {
                targetIndex = currentIndex - 1;
            }
        } else if (e.key === 'ArrowDown') {
            if (currentIndex < rows.length - 1) {
                targetIndex = currentIndex + 1;
            }
        }

        if (targetIndex !== -1 && targetIndex !== currentIndex) {
            e.preventDefault(); // 브라우저 스크롤 등 기본 방향키 동작 방지
            const targetRow = rows[targetIndex];
            const nextId = targetRow.getAttribute('data-id');
            if (nextId) {
                const prevId = selectedSetupLogId;
                selectSetupLog(nextId);

                // 미저장 알림 등으로 취소되지 않고 정상 선택 변경 시 스크롤 부드럽게 동기화
                if (selectedSetupLogId != prevId) {
                    setTimeout(() => {
                        const newActiveRow = tbody.querySelector(`tr[data-id="${nextId}"]`);
                        if (newActiveRow && typeof newActiveRow.scrollIntoView === 'function') {
                            newActiveRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                        }
                    }, 10);
                }
            }
        }
    });
}

function setupRightResizer() {
    if (window.innerWidth <= 950) {
        const resizer = document.getElementById('setup-right-resizer');
        if (resizer) resizer.style.display = 'none';
        return;
    }

    const resizer = document.getElementById('setup-right-resizer');
    if (!resizer) return;
    const workPanel = document.getElementById('setup-work-memo-panel');
    const container = resizer.parentElement;
    let isResizing = false;

    resizer.addEventListener('mousedown', (e) => {
        isResizing = true;
        document.body.style.cursor = 'row-resize';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isResizing) return;
        const containerRect = container.getBoundingClientRect();
        const newHeight = e.clientY - containerRect.top;
        if (newHeight > 80 && newHeight < containerRect.height - 80) {
            workPanel.style.height = `${newHeight}px`;
            workPanel.style.flex = 'none';
        }
    });

    document.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = 'default';
        }
    });
}

/* ==========================================================================
   4. 메인 화면 렌더링 (Main Rendering)
   ========================================================================== */
function renderDetails() {
    const workspace = document.getElementById('setup-workspace');
    if (!workspace) return;

    // [추가] 프로젝트 단위 표시: 경로에 프로젝트 번호와 장비 대수
    const pathEl = document.getElementById('current-path');
    const projectNo = window.getSetupProjectNo(currentPath.site, currentPath.equip);
    if (pathEl && projectNo) {
        const equips = window.getSetupProjectEquips(currentPath.site, currentPath.equip);
        let models = [];
        try {
            const em = JSON.parse(localStorage.getItem('equipment_models')) || [];
            models = [...new Set(equips.map(e => {
                const name = e.split('::')[0];
                const m = em.find(x => x.name === name || x.abbr === name);
                return (m && m.abbr) ? m.abbr : name;
            }))];
        } catch (e) { }
        pathEl.textContent = `📍 ${currentPath.site} > 프로젝트 ${projectNo} (${models.join(', ')}${equips.length > 1 ? ` · ${equips.length}대` : ''})`;
    }

    isSetupLogEditMode = false;
    const card = document.getElementById('setup-log-card');
    if (card) card.classList.remove('edit-mode');
    const settingBtn = document.querySelector('#setup-log-card .btn-list-setting');
    if (settingBtn) {
        settingBtn.classList.remove('active');
        settingBtn.title = "목록 편집";
    }

    selectedSetupLogId = null;
    originalSetupLogMemo = "";
    originalSetupLogIssue = "";
    const memoArea = document.getElementById('setup-log-detail-memo');
    if (memoArea) memoArea.value = "";
    const issueArea = document.getElementById('setup-equip-issue-memo');
    if (issueArea) issueArea.value = "";

    // 셋업 일지 리스트 로드
    renderSetupLogList();

    // 셋업 이슈(특이사항) 로드
    renderSetupIssue();

    const lastSetupLog = localStorage.getItem(`lastSetupLog_${currentPath.site}_${currentPath.equip}`);
    if (lastSetupLog) {
        setTimeout(() => selectSetupLog(Number(lastSetupLog)), 50);
    } else {
        const logs = window.getSetupProjectData(currentPath.site, currentPath.equip).setupLogs;
        if (logs.length > 0) {
            setTimeout(() => selectSetupLog(logs[0].id), 50);
        }
    }
}

function renderSetupIssue() {
    const issueArea = document.getElementById('setup-equip-issue-memo');
    if (!issueArea) return;

    if (selectedSetupLogId !== null && currentPath.site && currentPath.equip) {
        const logs = window.getSetupProjectData(currentPath.site, currentPath.equip).setupLogs;
        const log = logs.find(l => l.id == selectedSetupLogId);
        const val = log ? (log.specialNote || log.special_note || '') : '';
        issueArea.value = val;
        originalSetupLogIssue = val;
    } else {
        issueArea.value = '';
        originalSetupLogIssue = '';
    }

    const issueSaveBtn = document.getElementById('btn-save-setup-issue');
    if (issueSaveBtn) {
        issueSaveBtn.classList.remove('btn-orange-sm');
        issueSaveBtn.classList.add('btn-green-sm');
    }
}

async function saveSetupIssue() {
    if (!currentPath.site || !currentPath.equip) return alert('장비를 먼저 선택해주세요.');
    if (!selectedSetupLogId) return alert('셋업 일지 목록에서 항목을 먼저 선택해주세요.');

    const issueArea = document.getElementById('setup-equip-issue-memo');
    const issueContent = issueArea ? issueArea.value : '';

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const logEquip = window.findSetupLogEquip(currentPath.site, currentPath.equip, selectedSetupLogId);
    const equipKey = `${currentPath.site}::${logEquip}`;
    let data = setupData[equipKey] || {};

    const logIndex = data.setupLogs ? data.setupLogs.findIndex(l => l.id == selectedSetupLogId) : -1;
    if (logIndex > -1) {
        data.setupLogs[logIndex].specialNote = issueContent;
        data.setupLogs[logIndex].special_note = issueContent;
        setupData[equipKey] = data;
        localStorage.setItem('setup_data', JSON.stringify(setupData));

        const success = await window.syncSetupDataDB(currentPath.site, logEquip, null, data.setupLogs); // [DB 동기화]
        if (success) {
            originalSetupLogIssue = issueContent;
            const saveBtn = document.getElementById('btn-save-setup-issue');
            if (saveBtn) {
                saveBtn.classList.remove('btn-orange-sm');
                saveBtn.classList.add('btn-green-sm');
            }
            if (typeof addSystemLog === 'function') {
                addSystemLog('UPDATE_SETUP_LOG_NOTE', currentPath.equip, `셋업 일지 특이사항 저장 (ID: ${selectedSetupLogId})`);
            }
            alert('셋업 이슈(특이사항)가 저장되었습니다.');
        } else {
            alert('저장 중 오류가 발생했습니다.');
        }
    } else {
        alert('선택된 일지 항목을 찾을 수 없습니다.');
    }
}
window.saveSetupIssue = saveSetupIssue;

function openSetupRegisterModal() {
    if (!currentPath.site || !currentPath.equip) return alert('장비를 먼저 선택해주세요.');
    // [요청] 작업 등록 → 바로 셋업 작업 기록 창 (셋업 작업 등록 창은 쓰지 않음)
    //  - 셋업 구분·세부 구분은 진행률에서 마지막 완료 항목의 다음 것으로 자동 선택 (창에서 바꿀 수 있음)
    const next = (typeof window.getNextSetupSub === 'function') ? window.getNextSetupSub(currentPath.site, currentPath.equip) : null;
    if (typeof window.openSetupLogRegisterModal === 'function') {
        window.openSetupLogRegisterModal(currentPath.site, currentPath.equip, next ? next.sub : '', '', false, false, next ? next.category : '');
    }
}
window.openSetupRegisterModal = openSetupRegisterModal;

/* ==========================================================================
   5. 셋업 진행 세부사항 관리 (Setup Detail List Management)
   ========================================================================== */
function renderSetupDetailList() {
    const tbody = document.getElementById('setup-detail-body');
    if (!tbody || !currentPath.site || !currentPath.equip) return;

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const equipKey = `${currentPath.site}::${currentPath.equip}`;
    let data = setupData[equipKey] || {};

    // 초기 데이터 설정 (기본 항목)
    if (!data.setupDetails) {
        const detailKey = `details_${currentPath.site}_${currentPath.equip}`;
        const detailData = JSON.parse(localStorage.getItem(detailKey)) || {};

        const equipParts = currentPath.equip.split('::');
        const equipRawName = equipParts[0];
        const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
        const matchedModel = equipmentModels.find(m => m.name === equipRawName || m.abbr === equipRawName);
        const actualModelName = matchedModel ? matchedModel.name : equipRawName;

        // [수정] 장비의 셋업 구분 템플릿 > 모델별 사본 > 공통
        const templateToUse = window.getSetupTemplateRawForEquip(currentPath.site, currentPath.equip, actualModelName);

        data.setupDetails = templateToUse.map((item, idx) => ({
            id: Date.now() + idx, category: window.mapSetupCategory(item.category, item.subcategory, item.content),
            subcategory: item.subcategory || '', content: item.content,
            startDate: "", date: "", estDays: item.estDays || "1",
            completed: false, execStartDate: "", delayReason: ""
        }));

        setupData[equipKey] = data;
        localStorage.setItem('setup_data', JSON.stringify(setupData));
        window.syncSetupDataDB(currentPath.site, currentPath.equip, data.setupDetails, null); // [DB 동기화]
    }

    // [요청] '셋업 완료' 항목이 없는 경우, 강제로 추가하여 복구
    if (data.setupDetails) {
        const hasCompletionItem = data.setupDetails.some(item => item.content === '셋업 완료' || item.subcategory === '셋업 완료');
        if (!hasCompletionItem) {
            data.setupDetails.push({
                id: Date.now() + 999, // 고유 ID
                category: window.SETUP_FINAL_CATEGORY,
                subcategory: "셋업 완료",
                content: "셋업 완료",
                startDate: "", estDays: "0", date: ""
            });
            setupData[equipKey] = data;
            localStorage.setItem('setup_data', JSON.stringify(setupData));
            window.syncSetupDataDB(currentPath.site, currentPath.equip, data.setupDetails, null); // [DB 동기화]
        }
    }

    // 편집 모드 확인
    const card = document.getElementById('setup-detail-card');
    const isEditMode = card ? card.classList.contains('edit-mode') : false;

    tbody.innerHTML = '';

    // 셋업 구분: 사전 작업 + 1~9단계. 데이터에만 있는 다른 구분도 표시해야 저장 시 항목이 빠지지 않음
    const DEFAULT_CAT = '1단계 - 납품/정위치';
    const catOf = (item) => window.mapSetupCategory(item.category, item.subcategory, item.content) || DEFAULT_CAT;
    const categories = window.SETUP_CATEGORY_ORDER.slice();
    data.setupDetails.forEach(item => {
        const c = catOf(item);
        if (!categories.includes(c)) categories.splice(categories.length - 1, 0, c);
    });

    categories.forEach(cat => {
        // 카테고리 헤더 생성
        const headerRow = document.createElement('tr');
        headerRow.className = 'category-header-row';
        headerRow.dataset.category = cat;
        const addBtnClass = cat === window.SETUP_FINAL_CATEGORY ? 'display-none' : '';
        headerRow.innerHTML = `
            <td colspan="7" class="category-header">
                <span class="category-title">${cat}</span>
                <button class="btn-add-category ${addBtnClass}" onclick="addSetupDetailItem('${cat}')" title="항목 추가">+</button>
            </td>
        `;
        tbody.appendChild(headerRow);

        // 해당 카테고리의 아이템 필터링 및 렌더링
        // 구분이 비어 있는 기존 항목은 1단계에 표시 (옛 구분 이름은 단계로 변환)
        const items = data.setupDetails.filter(item => catOf(item) === cat);
        items.forEach(item => {
            const tr = document.createElement('tr');
            tr.className = 'item-row';
            tr.dataset.id = item.id;
            tr.dataset.category = cat; // 카테고리 정보 저장 (역산 기준점 식별용)
            tr.draggable = isEditMode;
            tr.dataset.delayReason = item.delayReason || "";
            tr.dataset.execStartDate = item.execStartDate || "";

            // [수정] '실행일(execStartDate)'이 등록된 경우에만 진행 중(녹색)으로 표시
            const isInProgress = item.execStartDate && !item.completed;
            if (isInProgress) {
                tr.classList.add('in-progress');
            }

            tr.dataset.completed = item.completed ? 'true' : 'false';

            const checkboxVisibilityClass = (!item.execStartDate && !item.completed && cat !== window.SETUP_FINAL_CATEGORY) ? 'visibility-hidden' : '';

            // [수정] 완료된 작업도 비활성화되지 않도록 disabled 속성을 제거하여 자유로운 수정 허용
            const inputDisabledAttr = '';
            const inputColorClass = item.completed ? 'color-completed' : 'color-normal';

            // [수정] 시작일 클릭 시 첫 번째 기록, 실행일 클릭 시 첫 번째 기록, 완료일 클릭 시 마지막 기록 팝업 호출
            const safeContent = item.content.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            
            let startDateClickAction = `event.preventDefault(); if(typeof window.openLogRegisterOrEditModeWithIndex==='function'){window.openLogRegisterOrEditModeWithIndex('${currentPath.site}', '${currentPath.equip}', '${safeContent}', '${item.startDate || ''}', false, 'first')}else{alert('팝업을 열 수 없습니다.');}`;
            let startDateCellHtml = `
                <input type="date" class="detail-start-date-input ${inputColorClass}" value="${item.startDate || ''}" ${inputDisabledAttr} onclick="${startDateClickAction}">
            `;

            let execDateClickAction = `event.preventDefault(); if(typeof window.openLogRegisterOrEditModeWithIndex==='function'){window.openLogRegisterOrEditModeWithIndex('${currentPath.site}', '${currentPath.equip}', '${safeContent}', '${item.execStartDate || ''}', false, 'first')}else{alert('팝업을 열 수 없습니다.');}`;
            let execStartDateCellHtml = `
                <input type="date" class="detail-exec-start-date-input ${inputColorClass}" value="${item.execStartDate || ''}" ${inputDisabledAttr} onclick="${execDateClickAction}">
            `;

            let dateClickAction = `event.preventDefault(); if(typeof window.openLogRegisterOrEditModeWithIndex==='function'){window.openLogRegisterOrEditModeWithIndex('${currentPath.site}', '${currentPath.equip}', '${safeContent}', '${item.date || ''}', true, 'last')}else{alert('팝업을 열 수 없습니다.');}`;
            let dateCellHtml = `
                <input type="date" class="detail-date-input ${inputColorClass}" value="${item.date || ''}" ${inputDisabledAttr} onclick="${dateClickAction}">
            `;

            let contentCellHtml = `
                <div style="display:flex; align-items:center; gap:5px;">
                    <input type="text" class="detail-content-input ${inputColorClass}" value="${escapeHtml(item.content)}" placeholder="항목 입력" style="flex:1;" ${inputDisabledAttr}>
                </div>
            `;

            const estVal = (item.estDays !== undefined && item.estDays !== null && item.estDays !== '') ? item.estDays : '1';
            let estDaysHtml = `<input type="text" class="detail-est-days-input input-est-days ${inputColorClass}" value="${estVal}" placeholder="0" ${inputDisabledAttr}>`;

            // [수정] 진행률 단순화: 시작일이 있으면 50%, 완료되면 100%
            let progressPct = 0;
            if (item.completed) progressPct = 100;
            else if (item.execStartDate) progressPct = 50;

            let progressColor = '#8b949e'; // 기본
            if (progressPct === 100) progressColor = '#3fb950'; // 완료 (초록)
            else if (progressPct > 0) progressColor = '#58a6ff'; // 진행중 (파랑)

            const actionCellHtml = `<div style="font-weight:bold; color:${progressColor}; font-size:12px;">${progressPct}%</div>`;

            tr.innerHTML = `
                <td>${contentCellHtml}</td>
                <td style="text-align: center;">${estDaysHtml}</td>
                <td>${startDateCellHtml}</td>
                <td>${execStartDateCellHtml}</td>
                <td>${dateCellHtml}</td>
                <td style="text-align: center;">${actionCellHtml}</td>
                <td style="text-align: center;"><button class="btn-del-sm" onclick="deleteSetupDetailItem(${item.id})">✕</button></td>
            `;
            tr.addEventListener('dragstart', () => tr.classList.add('dragging'));
            // 드래그 종료 시 자동 저장
            tr.addEventListener('dragend', () => { tr.classList.remove('dragging'); saveSetupDetails('REORDER_SETUP', '순서 변경'); });

            // [추가] 내부 입력 요소 클릭 시 드래그 간섭 방지
            tr.addEventListener('mousedown', (e) => {
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT' || e.target.classList.contains('date-display-text')) {
                    tr.draggable = false;
                }
            });
            tr.addEventListener('mouseup', () => {
                const card = document.getElementById('setup-detail-card');
                if (card && card.classList.contains('edit-mode')) tr.draggable = true;
            });
            tr.addEventListener('mouseleave', () => {
                const card = document.getElementById('setup-detail-card');
                if (card && card.classList.contains('edit-mode')) tr.draggable = true;
            });

            // 입력 변경 시 자동 저장 (텍스트는 change 이벤트로 과도한 저장 방지)
            tr.querySelectorAll('input').forEach(input => {
                const eventType = (input.type === 'text') ? 'change' : 'change';
                input.addEventListener(eventType, () => saveSetupDetails());

                // [추가] 날짜 입력 시 휴일 체크 및 알림
                if (input.type === 'date') {
                    input.addEventListener('change', () => checkAndAlertHoliday(input));
                }
            });

            // [수정] 시작일(예정일) 및 완료일 변경 시 작업일수 자동 역계산
            const estInput = tr.querySelector('.detail-est-days-input');
            if (estInput) {
                estInput.addEventListener('input', () => saveSetupDetails());
            }

            const recalcEstDays = () => {
                const sVal = tr.querySelector('.detail-start-date-input').value;
                const dVal = tr.querySelector('.detail-date-input').value;
                if (sVal && dVal) {
                    const s = new Date(sVal); const e = new Date(dVal);
                    if (!isNaN(s) && !isNaN(e) && e >= s) {
                        const diffDays = Math.ceil((e - s) / (1000 * 60 * 60 * 24)) + 1;
                        if (estInput) estInput.value = diffDays;
                    }
                }
                saveSetupDetails();
            };

            const startInput = tr.querySelector('.detail-start-date-input');
            if (startInput) startInput.addEventListener('change', recalcEstDays);
            
            const dateInput = tr.querySelector('.detail-date-input');
            if (dateInput) dateInput.addEventListener('change', recalcEstDays);

            tbody.appendChild(tr);
        });
    });

    // 초기 실행률 계산 및 표시
    updateExecutionRate();
}

function addSetupDetailItem(category) {
    if (!currentPath.site || !currentPath.equip) return alert('장비를 선택해주세요.');
    if (!category) category = "1단계 - 납품/정위치"; // 기본값

    const tbody = document.getElementById('setup-detail-body');
    const id = Date.now();
    const tr = document.createElement('tr');
    tr.className = 'item-row';

    const card = document.getElementById('setup-detail-card');
    const isEditMode = card ? card.classList.contains('edit-mode') : false;

    tr.dataset.id = id;
    tr.dataset.category = category; // 카테고리 설정
    tr.draggable = isEditMode;
    tr.innerHTML = `
            <td>
                <div style="display:flex; align-items:center; gap:5px;">
                    <input type="text" class="detail-content-input" value="" placeholder="새 항목" style="flex:1;">
                </div>
            </td>
            <td><input type="text" class="detail-est-days-input input-est-days color-normal" value="1" placeholder="0"></td>
            <td><input type="date" class="detail-start-date-input" value=""></td>
            <td><input type="date" class="detail-exec-start-date-input" value=""></td>
            <td><input type="date" class="detail-date-input" value=""></td>
            <td style="text-align: center;"><div style="font-weight:bold; color:var(--c-text-muted); font-size:12px;">0%</div></td>
        <td style="text-align: center;"><button class="btn-del-sm" onclick="deleteSetupDetailItem(${id})">✕</button></td>
    `;
    tr.addEventListener('dragstart', () => tr.classList.add('dragging'));
    tr.addEventListener('dragend', () => { tr.classList.remove('dragging'); saveSetupDetails('REORDER_SETUP', '순서 변경'); });

    // [추가] 내부 입력 요소 클릭 시 드래그 간섭 방지
    tr.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT' || e.target.classList.contains('date-display-text')) {
            tr.draggable = false;
        }
    });
    tr.addEventListener('mouseup', () => {
        const card = document.getElementById('setup-detail-card');
        if (card && card.classList.contains('edit-mode')) tr.draggable = true;
    });
    tr.addEventListener('mouseleave', () => {
        const card = document.getElementById('setup-detail-card');
        if (card && card.classList.contains('edit-mode')) tr.draggable = true;
    });

    // 입력 변경 감지 이벤트 추가
    tr.querySelectorAll('input').forEach(input => {
        const eventType = (input.type === 'text') ? 'change' : 'change';
        input.addEventListener(eventType, () => saveSetupDetails());

        // [추가] 날짜 입력 시 휴일 체크 및 알림
        if (input.type === 'date') {
            input.addEventListener('change', () => checkAndAlertHoliday(input));
        }
    });

    const estInput = tr.querySelector('.detail-est-days-input');
    if (estInput) {
        estInput.addEventListener('input', () => saveSetupDetails());
    }

    const recalcEstDays = () => {
        const sVal = tr.querySelector('.detail-start-date-input').value;
        const dVal = tr.querySelector('.detail-date-input').value;
        if (sVal && dVal) {
            const s = new Date(sVal); const e = new Date(dVal);
            if (!isNaN(s) && !isNaN(e) && e >= s) {
                const diffDays = Math.ceil((e - s) / (1000 * 60 * 60 * 24)) + 1;
                if (estInput) estInput.value = diffDays;
            }
        }
        saveSetupDetails();
    };

    const startInput = tr.querySelector('.detail-start-date-input');
    if (startInput) startInput.addEventListener('change', recalcEstDays);
    
    const dateInput = tr.querySelector('.detail-date-input');
    if (dateInput) dateInput.addEventListener('change', recalcEstDays);

    // 해당 카테고리의 마지막 위치 찾기
    const rows = Array.from(tbody.children);
    const headerIndex = rows.findIndex(r => r.classList.contains('category-header-row') && r.dataset.category === category);
    let insertAfterNode = null;

    if (headerIndex !== -1) {
        insertAfterNode = rows[headerIndex];
        for (let i = headerIndex + 1; i < rows.length; i++) {
            if (rows[i].classList.contains('category-header-row')) break;
            insertAfterNode = rows[i];
        }
    }

    if (insertAfterNode && insertAfterNode.nextSibling) tbody.insertBefore(tr, insertAfterNode.nextSibling);
    else tbody.appendChild(tr);

    saveSetupDetails('ADD_SETUP_ITEM', `Category: ${category}`); // 항목 추가 후 자동 저장 및 로그
}

function deleteSetupDetailItem(id) {
    const row = document.querySelector(`#setup-detail-body tr[data-id="${id}"]`);
    if (row) {
        row.remove();
        saveSetupDetails('DELETE_SETUP_ITEM', `ID: ${id}`); // 삭제 후 자동 저장 및 로그
    }
}

function toggleSetupDetailDeleteMode(btn) {
    const card = document.getElementById('setup-detail-card');
    if (card) {
        saveSetupDetails(); // 모드 전환 전 저장
        card.classList.toggle('edit-mode');
        btn.classList.toggle('active');

        const isEditMode = card.classList.contains('edit-mode');

        // 리스트 불러오기 버튼 토글
        const loadBtn = document.getElementById('btn-load-setup-list');
        if (loadBtn) loadBtn.style.display = isEditMode ? 'block' : 'none';

        // [추가] 초기화 버튼 토글
        const resetBtn = document.getElementById('btn-reset-setup-date');
        if (resetBtn) resetBtn.style.display = isEditMode ? 'inline-block' : 'none';

        // [추가] 정렬 버튼 토글
        const alignBtn = document.getElementById('btn-align-setup-today');
        if (alignBtn) alignBtn.style.display = isEditMode ? 'inline-block' : 'none';

        renderSetupDetailList(); // 리스트 재렌더링 (입력창 활성/비활성 적용)
    }
}

function saveSetupDetails(logAction = 'UPDATE_SETUP_DETAILS', logDetails = '셋업 상세 내역 수정') {
    if (!currentPath.site || !currentPath.equip) return alert('장비를 선택해주세요.');

    // [수정] 모바일 등 입력창이 없는 뷰에서도 데이터 손실 방지를 위해 기존 데이터 로드
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const equipKey = `${currentPath.site}::${currentPath.equip}`;
    let data = setupData[equipKey] || {};
    // ID로 기존 아이템을 빠르게 찾기 위한 맵 생성
    const originalDetailsMap = new Map((data.setupDetails || []).map(i => [i.id, i]));

    const rows = document.querySelectorAll('#setup-detail-body tr');
    const newDetails = [];
    let currentCategory = "1단계 - 납품/정위치";

    let totalItems = 0;
    let completedItems = 0;

    rows.forEach(row => {
        if (row.classList.contains('category-header-row')) {
            currentCategory = row.dataset.category;
            return;
        }

        const id = parseInt(row.dataset.id);
        if (isNaN(id)) return;

        // 기존 아이템 가져오기
        const originalItem = originalDetailsMap.get(id) || {};

        const completed = row.dataset.completed === 'true';

        // 입력 요소가 없으면(모바일 뷰 등) 기존 데이터 유지
        const contentInput = row.querySelector('.detail-content-input');
        const content = contentInput ? contentInput.value : (originalItem.content || "");

        // [수정] DOM에 입력창이 없으면 dataset.date 확인 (모바일 팝업 수정 대응)
        const dateInput = row.querySelector('.detail-date-input');
        let date = "";
        if (row.dataset.date !== undefined) {
            date = row.dataset.date;
        } else {
            date = dateInput ? dateInput.value : (originalItem.date || "");
        }

        const startDateInput = row.querySelector('.detail-start-date-input');
        const startDate = startDateInput ? startDateInput.value : (originalItem.startDate || "");

        // [추가] 실행 시작일 (execStartDate) 저장
        const execStartDateInput = row.querySelector('.detail-exec-start-date-input');
        let execStartDate = "";
        if (row.dataset.execStartDate !== undefined) { // dataset이 우선 (모달에서 업데이트됨)
            execStartDate = row.dataset.execStartDate;
        } else { // 입력 필드가 있다면 입력 필드 값 사용
            execStartDate = execStartDateInput ? execStartDateInput.value : (originalItem.execStartDate || "");
        }

        const estInput = row.querySelector('.detail-est-days-input');

        let estDays = "0";
        if (estInput) {
            estDays = estInput.value.trim();
            if (estDays === "") estDays = "1"; // 빈 값은 1로 저장
        } else {
            estDays = originalItem.estDays || "1";
        }

        // [FIX] DOM 상태를 우선 저장 (완료 해제 시 빈 문자열로 설정된 값을 저장하기 위함)
        // originalItem fallback을 제거하여, DOM에서 초기화된 값이 무시되지 않도록 수정 (execStartDate도 포함)
        const delayReason = row.dataset.delayReason !== undefined ? row.dataset.delayReason : "";

        // 세부 구분(subcategory)·작업자는 화면에 입력칸이 없으므로 기존 값 유지 (빠지면 일지와 연결이 끊어짐)
        newDetails.push({ id, completed, content, date, startDate, estDays, category: currentCategory, delayReason, execStartDate,
                          subcategory: originalItem.subcategory || '', worker: originalItem.worker || '' });

        // 실행률 계산용 카운트
        totalItems++;
        if (completed) completedItems++;
    });

    data.setupDetails = newDetails;
    setupData[equipKey] = data;
    localStorage.setItem('setup_data', JSON.stringify(setupData));
    window.syncSetupDataDB(currentPath.site, currentPath.equip, newDetails, null); // [DB 동기화]

    // 실행률 업데이트
    updateExecutionRate(completedItems, totalItems);

    // [추가] 시스템 로그 기록
    if (typeof addSystemLog === 'function') {
        addSystemLog(logAction, currentPath.equip, logDetails);
    }
}

function updateExecutionRate(completed, total) {
    // 인자가 없으면 DOM에서 다시 계산
    if (completed === undefined || total === undefined) {
        const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
        if (typeof currentPath !== 'undefined' && currentPath.site && currentPath.equip) {
            const equipKey = `${currentPath.site}::${currentPath.equip}`;
            const data = setupData[equipKey] || {};
            const details = data.setupDetails || [];
            total = details.length;
            completed = details.filter(d => d.completed).length;
        } else {
            total = 0; completed = 0;
        }
    }

    const rate = total === 0 ? 0 : Math.round((completed / total) * 100);
    const rateEl = document.getElementById('setup-progress-rate');
    if (rateEl) {
        rateEl.textContent = `${rate}%`;
        rateEl.classList.remove('rate-text-100', 'rate-text-mid', 'rate-text-0');
        if (rate === 100) rateEl.classList.add('rate-text-100');
        else if (rate > 0) rateEl.classList.add('rate-text-mid');
        else rateEl.classList.add('rate-text-0');
    }
}

function getSetupCategoryOptions() {
    // [수정] 현재 장비의 셋업 구분 템플릿 (없으면 공통)
    let list = window.getSetupTemplateRawForEquip(currentPath.site, currentPath.equip);
    const combined = typeof window.normalizeSetupTemplate === 'function' ? window.normalizeSetupTemplate(list) : [...list];
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    if (typeof currentPath !== 'undefined' && currentPath.site && currentPath.equip) {
        const equipKey = `${currentPath.site}::${currentPath.equip}`;
        const data = setupData[equipKey] || {};
        if (Array.isArray(data.setupDetails)) {
            data.setupDetails.forEach(d => {
                if (d.category) {
                    combined.push({ category: d.category, subcategory: d.subcategory || d.content || d.category });
                }
            });
        }
    }
    return combined;
}

function buildCategoryOptionsHtml(selectedCat = '') {
    const tplList = getSetupCategoryOptions();
    const categories = Array.from(new Set(tplList.map(t => t.category).filter(Boolean)));
    let html = '<option value="">선택</option>';
    let matched = false;
    categories.forEach(cat => {
        const isSel = (cat === selectedCat);
        if (isSel) matched = true;
        html += `<option value="${escapeHtml(cat)}"${isSel ? ' selected' : ''}>${escapeHtml(cat)}</option>`;
    });
    if (selectedCat && !matched) {
        html += `<option value="${escapeHtml(selectedCat)}" selected>${escapeHtml(selectedCat)}</option>`;
    }
    return html;
}

function buildSubcategoryOptionsHtml(category = '', selectedSubcat = '') {
    const tplList = getSetupCategoryOptions();
    let subItems = [];
    if (category) {
        subItems = tplList.filter(t => t.category === category).map(t => t.subcategory || t.content || t.category).filter(Boolean);
    }
    const uniqueSubs = Array.from(new Set(subItems));
    let html = '<option value="">선택</option>';
    let matched = false;
    uniqueSubs.forEach(sub => {
        const isSel = (sub === selectedSubcat);
        if (isSel) matched = true;
        html += `<option value="${escapeHtml(sub)}"${isSel ? ' selected' : ''}>${escapeHtml(sub)}</option>`;
    });
    if (selectedSubcat && !matched) {
        html += `<option value="${escapeHtml(selectedSubcat)}" selected>${escapeHtml(selectedSubcat)}</option>`;
    }
    return html;
}

function handleSetupLogCategoryChange(catSelect, id) {
    const row = catSelect.closest('tr');
    if (!row) return;
    const subcatSelect = row.querySelector('.edit-cell-subcategory');
    if (!subcatSelect) return;
    const newCat = catSelect.value;
    subcatSelect.innerHTML = buildSubcategoryOptionsHtml(newCat, '');
}
window.handleSetupLogCategoryChange = handleSetupLogCategoryChange;

function handleSetupLogSubcategoryChange(subcatSelect, id) {
    const row = subcatSelect.closest('tr');
    if (!row) return;
    const contentInput = row.querySelector('.edit-cell-content');
    if (contentInput && !contentInput.value.trim() && subcatSelect.value) {
        contentInput.value = subcatSelect.value;
    }
}
window.handleSetupLogSubcategoryChange = handleSetupLogSubcategoryChange;

function renderSetupLogList() {
    const tbody = document.getElementById('setup-log-body');
    if (!tbody || !currentPath.site || !currentPath.equip) return;

    // 셋업 진행률 (일지가 바뀔 때마다 같이 갱신, HOME 셋업 관리와 같은 화면)
    if (typeof window.renderSetupProgress === 'function') {
        window.renderSetupProgress(document.getElementById('setup-progress-body'), currentPath.site, currentPath.equip);
    }
    // 왼쪽 프로젝트 카드의 진행률·상태도 같이 갱신
    if (typeof window.refreshSetupProjectItem === 'function') {
        window.refreshSetupProjectItem(currentPath.site, currentPath.equip);
    }

    // 프로젝트(같은 프로젝트 번호) 장비들의 일지를 합쳐서 표시
    const logs = window.getSetupProjectData(currentPath.site, currentPath.equip).setupLogs;

    const filterText = document.getElementById('setup-log-filter-date') ? document.getElementById('setup-log-filter-date').value.trim().toLowerCase() : '';
    let filteredLogs = logs;
    if (filterText) {
        filteredLogs = logs.filter(l =>
            (l.date && l.date.includes(filterText)) ||
            (l.category && l.category.toLowerCase().includes(filterText)) ||
            (l.subcategory && l.subcategory.toLowerCase().includes(filterText)) ||
            (l.subOptions && l.subOptions.toLowerCase().includes(filterText)) ||
            (l.content && l.content.toLowerCase().includes(filterText)) ||
            (l.worker && l.worker.toLowerCase().includes(filterText)) ||
            (l.company && l.company.toLowerCase().includes(filterText)) ||
            (l.memo && l.memo.toLowerCase().includes(filterText)) ||
            (l.specialNote && l.specialNote.toLowerCase().includes(filterText)) ||
            (l.special_note && l.special_note.toLowerCase().includes(filterText)) ||
            (l.parts && l.parts.toLowerCase().includes(filterText))
        );
    }

    // 날짜 내림차순 정렬
    filteredLogs.sort((a, b) => new Date(b.date) - new Date(a.date));

    tbody.innerHTML = filteredLogs.map(item => {
        // 셋업 구분은 단계 표시 없이 이름만 (예: '1단계 - 납품/정위치' → '납품/정위치')
        const catText = (item.category || '').replace(/^\s*\d+\s*단계\s*-\s*/, '') || '-';
        const subcatText = item.subcategory || '-';
        // [추가] 세부 선택항목 (예: EXH, Bulk) 은 세부 구분 아래에 작게 표시
        const subOptHtml = item.subOptions ? `<div class="setup-log-subopt">${escapeHtml(item.subOptions)}</div>` : '';
        const contentText = item.content || '-';
        const contentHtml = (escapeHtml(contentText) || '-').replace(/\[지연\]/g, '<span class="tag-delayed">[지연]</span>');

        if (isSetupLogEditMode) {
            const catSelectHtml = `<select class="edit-cell-select edit-cell-category" onchange="handleSetupLogCategoryChange(this, ${item.id})" onclick="event.stopPropagation()">${buildCategoryOptionsHtml(item.category)}</select>`;
            const subcatSelectHtml = `<select class="edit-cell-select edit-cell-subcategory" onchange="handleSetupLogSubcategoryChange(this, ${item.id})" onclick="event.stopPropagation()">${buildSubcategoryOptionsHtml(item.category, item.subcategory)}</select>`;
            const contentInputHtml = `<input type="text" class="edit-cell-input edit-cell-content" value="${escapeHtml(item.content || '')}" placeholder="내용 입력" onclick="event.stopPropagation()">`;

            return `<tr data-id="${item.id}" data-equip="${escapeHtml(item._equip)}" onclick="selectSetupLog(${item.id})" class="${selectedSetupLogId == item.id ? 'active-log' : ''}" style="cursor: pointer;">
                <td class="log-date">${item.date}</td>
                <td class="log-category" style="padding: 2px 4px; vertical-align: middle;">${catSelectHtml}</td>
                <td class="log-subcategory" style="padding: 2px 4px; vertical-align: middle;">${subcatSelectHtml}</td>
                <td class="log-content" style="padding: 2px 4px; vertical-align: middle;">${contentInputHtml}</td>
                <td class="log-worker">${escapeHtml(item.worker)}</td>
                <td class="log-md" style="color:var(--c-yellow); font-weight:bold;">${item.md ? item.md : '0'}</td>
                <td class="manage-col" style="text-align: center; vertical-align:middle;">
                    <button class="btn-del-sm" onclick="event.stopPropagation(); deleteSetupLogItem(${item.id})">✕</button>
                </td>
            </tr>`;
        }

        return `<tr data-id="${item.id}" data-equip="${escapeHtml(item._equip)}" onclick="selectSetupLog(${item.id})" class="${selectedSetupLogId == item.id ? 'active-log' : ''}" style="cursor: pointer;">
            <td class="log-date">${item.date}</td>
            <td class="log-category" style="text-align:center; vertical-align:middle; color:var(--c-text-muted); font-size:12px;">${escapeHtml(catText)}</td>
            <td class="log-subcategory" style="text-align:center; vertical-align:middle; color:var(--c-text-muted); font-size:12px;">${escapeHtml(subcatText)}${subOptHtml}</td>
            <td class="log-content" style="text-align:left; vertical-align:middle;">${contentHtml}</td>
            <td class="log-worker">${escapeHtml(item.worker)}</td>
            <td class="log-md" style="color:var(--c-yellow); font-weight:bold;">${item.md ? item.md : '0'}</td>
            <td class="manage-col" style="text-align: center; vertical-align:middle;">
                <button class="btn-edit" onclick="event.stopPropagation(); if(typeof window.openLogForEditing === 'function'){ window.openLogForEditing(currentPath.site, this.closest('tr').dataset.equip, ${item.id}); } else { toggleSetupLogEdit(${item.id}); }">✏️</button>
                <button class="btn-del-sm" onclick="event.stopPropagation(); deleteSetupLogItem(${item.id})">✕</button>
            </td>
        </tr>`;
    }).join('');
}

function selectSetupLog(id) {
    const numericId = (!isNaN(id) && id !== null && id !== '') ? Number(id) : id;

    // 포커스가 텍스트 입력창 등에 머물러 있으면 키보드 네비게이션이 방해받지 않도록 해제
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName.toUpperCase())) {
        document.activeElement.blur();
    }

    // 저장되지 않은 변경사항 확인
    const memoArea = document.getElementById('setup-log-detail-memo');
    const issueArea = document.getElementById('setup-equip-issue-memo');
    const memoChanged = selectedSetupLogId !== null && memoArea && memoArea.value !== originalSetupLogMemo;
    const issueChanged = selectedSetupLogId !== null && issueArea && issueArea.value !== originalSetupLogIssue;

    if (memoChanged || issueChanged) {
        if (!confirm("저장되지 않은 변경사항이 있습니다. 저장하지 않고 다른 항목을 선택하시겠습니까?")) {
            return;
        }
    }

    selectedSetupLogId = numericId;
    localStorage.setItem(`lastSetupLog_${currentPath.site}_${currentPath.equip}`, numericId);

    // UI 업데이트 (행 강조)
    const rows = document.querySelectorAll('#setup-log-body tr');
    rows.forEach(row => row.classList.remove('active-log'));
    const targetRow = document.querySelector(`#setup-log-body tr[data-id="${numericId}"]`);
    if (targetRow) targetRow.classList.add('active-log');

    // [중요] 편집 모드가 아닐 때만 전체 목록 재렌더링
    if (!isSetupLogEditMode) {
        renderSetupLogList();
    }

    // 데이터 로드
    const logs = window.getSetupProjectData(currentPath.site, currentPath.equip).setupLogs;
    // [수정] ID 비교 시 타입 불일치 방지를 위해 == 사용 (HTML 속성은 문자열일 수 있음)
    const log = logs.find(l => l.id == numericId);

    if (memoArea) {
        const val = log ? (log.memo || "") : "";
        memoArea.value = val;
        originalSetupLogMemo = val; // 원본 상태 업데이트

        // 버튼 색상 초기화
        const saveBtn = document.getElementById('btn-save-setup-log-memo');
        if (saveBtn) {
            saveBtn.classList.remove('btn-orange-sm');
            saveBtn.classList.add('btn-green-sm');
        }
    }

    if (issueArea) {
        const issueVal = log ? (log.specialNote || log.special_note || "") : "";
        issueArea.value = issueVal;
        originalSetupLogIssue = issueVal; // 원본 상태 업데이트

        // 버튼 색상 초기화
        const issueSaveBtn = document.getElementById('btn-save-setup-issue');
        if (issueSaveBtn) {
            issueSaveBtn.classList.remove('btn-orange-sm');
            issueSaveBtn.classList.add('btn-green-sm');
        }
    }

    // [추가] 셋업 물품 카드 구성 및 렌더링
    // [요청] 셋업 물품은 셋업 이슈 줄(셋업 이슈 입력창 좌측)에 배치, 작업 내용은 전체 너비로 표시
    const memoInput = document.getElementById('setup-equip-issue-memo');
    let replacedPartsContainer = document.getElementById('setup-replaced-parts-container');

    if (memoInput && !replacedPartsContainer) {
        const memoParent = memoInput.parentNode;

        const flexWrapper = document.createElement('div');
        flexWrapper.id = 'setup-memo-flex-wrapper';
        flexWrapper.style.display = 'flex';
        flexWrapper.style.gap = '15px';
        flexWrapper.style.height = '100%';
        flexWrapper.style.flex = '1';
        flexWrapper.style.minHeight = '0';

        replacedPartsContainer = document.createElement('div');
        replacedPartsContainer.id = 'setup-replaced-parts-container';
        replacedPartsContainer.style.display = 'flex';
        replacedPartsContainer.style.flexDirection = 'column';
        replacedPartsContainer.style.background = 'var(--c-surface)';
        replacedPartsContainer.style.border = '1px solid var(--c-border)';
        replacedPartsContainer.style.borderRadius = '6px';
        replacedPartsContainer.style.overflow = 'hidden';
        replacedPartsContainer.style.minHeight = '0';

        // [추가] 모바일: 셋업 물품이 없으면 접어 두고 이 버튼만 표시, 누르면 펼침 (PC에서는 숨김)
        const partsOpenBtn = document.createElement('button');
        partsOpenBtn.type = 'button';
        partsOpenBtn.id = 'setup-parts-open-btn';
        partsOpenBtn.className = 'btn-gray setup-log-part-open-btn';
        partsOpenBtn.textContent = '+ 셋업 물품 추가';
        partsOpenBtn.onclick = () => {
            replacedPartsContainer.classList.remove('parts-collapsed');
            const search = document.getElementById('setup-parts-search');
            if (search && !search.disabled) search.focus();
        };
        replacedPartsContainer.appendChild(partsOpenBtn);

        const partsTitle = document.createElement('div');
        partsTitle.style.padding = '8px 12px';
        partsTitle.style.background = 'var(--c-surface-2)';
        partsTitle.style.borderBottom = '1px solid var(--c-border)';
        partsTitle.style.fontWeight = 'bold';
        partsTitle.style.fontSize = '13px';
        partsTitle.style.color = 'var(--c-text)';
        partsTitle.textContent = '셋업 물품';
        replacedPartsContainer.appendChild(partsTitle);

        // [추가] 물품 검색·추가 입력창 (입력하면 제안 목록 표시)
        const partsSearch = document.createElement('input');
        partsSearch.type = 'text';
        partsSearch.id = 'setup-parts-search';
        partsSearch.className = 'input-dark';
        partsSearch.autocomplete = 'off';
        partsSearch.spellcheck = false;
        partsSearch.style.cssText = 'margin:8px; width:calc(100% - 16px); height:30px; box-sizing:border-box; font-size:12px;';
        replacedPartsContainer.appendChild(partsSearch);
        setupSetupPartsSearch(partsSearch);

        const partsList = document.createElement('ul');
        partsList.id = 'setup-replaced-parts-list';
        partsList.style.listStyle = 'none';
        partsList.style.margin = '0';
        partsList.style.padding = '0';
        partsList.style.overflowY = 'auto';
        partsList.style.flex = '1';
        partsList.style.minHeight = '0';
        replacedPartsContainer.appendChild(partsList);

        const memoWrapper = document.createElement('div');
        memoWrapper.style.flex = '1';
        memoWrapper.style.display = 'flex';
        memoWrapper.style.flexDirection = 'column';
        memoWrapper.style.minWidth = '0';

        flexWrapper.style.flexDirection = 'row';
        replacedPartsContainer.style.flex = '0 0 280px';
        replacedPartsContainer.style.maxHeight = 'none';
        memoWrapper.style.flex = '1';
        memoWrapper.style.minHeight = '0';

        memoParent.insertBefore(flexWrapper, memoInput);
        memoWrapper.appendChild(memoInput);
        flexWrapper.appendChild(replacedPartsContainer);
        flexWrapper.appendChild(memoWrapper);

        memoInput.style.flex = '1';
        memoInput.style.width = '100%';
        memoInput.style.minHeight = '0';
        memoInput.style.resize = 'none';
        memoInput.style.overflowY = 'auto';
        memoInput.style.boxSizing = 'border-box';
    }

    renderSetupLogParts(log);
}

/* ==========================================================================
   [추가] 셋업 물품 (작업 내용 옆) : 검색 제안박스로 추가, 비용 구분 변경, 삭제
   - 선택한 셋업 일지의 parts 에 "[비용구분] 물품명, ..." 형식으로 저장 (작업 기록 창과 같은 형식)
   ========================================================================== */
const SETUP_PART_COSTS = ['무상(셋업)', '무상(중고)', '유상', '기타'];

function parseSetupParts(partsData) {
    return String(partsData || '').split(',').map(x => x.trim()).filter(Boolean).map(text => {
        const m = text.match(/^\[(.*?)\]\s*(.*)$/);
        return m ? { name: m[2], costType: m[1] } : { name: text, costType: '무상(셋업)' };
    });
}

function getSelectedSetupLog() {
    if (selectedSetupLogId === null || !currentPath.site || !currentPath.equip) return null;
    return window.getSetupProjectData(currentPath.site, currentPath.equip).setupLogs.find(l => l.id == selectedSetupLogId) || null;
}

function renderSetupLogParts(log) {
    const partsList = document.getElementById('setup-replaced-parts-list');
    const search = document.getElementById('setup-parts-search');
    if (search) {
        search.disabled = !log;
        search.placeholder = log ? '🔍 물품 검색 후 선택하여 추가' : '셋업 일지를 먼저 선택하세요';
    }
    if (!partsList) return;

    const parts = log ? parseSetupParts(log.parts) : [];

    // [추가] 모바일 접기: 다른 일지를 고르면 물품 유무로 다시 정함 (물품 없으면 접힘), 같은 일지에서는 물품이 생기면 펼침
    const container = document.getElementById('setup-replaced-parts-container');
    if (container) {
        const logKey = log ? String(log.id) : '';
        if (container.dataset.logId !== logKey) {
            container.dataset.logId = logKey;
            container.classList.toggle('parts-collapsed', !parts.length);
        } else if (parts.length) {
            container.classList.remove('parts-collapsed');
        }
    }

    partsList.innerHTML = '';
    if (!parts.length) {
        partsList.innerHTML = '<li style="padding:20px; text-align:center; color:var(--c-text-muted); font-size:12px;">선택된 물품 없음</li>';
        return;
    }
    parts.forEach((part, idx) => {
        const li = document.createElement('li');
        li.style.cssText = 'padding:6px 8px 6px 10px; border-bottom:1px solid var(--c-border); font-size:12px; color:var(--c-text-2); display:flex; align-items:center; gap:6px;';
        const costOptions = [...new Set([...SETUP_PART_COSTS, part.costType])].map(c =>
            `<option value="${escapeHtml(c)}" ${c === part.costType ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
        li.innerHTML = `
            <span style="flex:1; min-width:0; font-weight:bold; color:var(--c-blue); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(part.name)}">${escapeHtml(part.name)}</span>
            <select class="setup-part-cost" style="flex-shrink:0; background:var(--c-bg); border:1px solid var(--c-border); color:var(--c-text); border-radius:3px; padding:1px 2px; font-size:10px;">${costOptions}</select>
            <button type="button" class="btn-del-sm" style="flex-shrink:0;" title="삭제">✕</button>`;
        li.querySelector('.setup-part-cost').onchange = (e) => {
            parts[idx].costType = e.target.value;
            saveSetupLogParts(parts);
        };
        li.querySelector('.btn-del-sm').onclick = () => {
            if (!confirm(`'${part.name}' 물품을 삭제하시겠습니까?`)) return;
            parts.splice(idx, 1);
            saveSetupLogParts(parts);
        };
        partsList.appendChild(li);
    });
}

async function saveSetupLogParts(parts) {
    if (selectedSetupLogId === null) return;
    const logEquip = window.findSetupLogEquip(currentPath.site, currentPath.equip, selectedSetupLogId);
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const equipKey = `${currentPath.site}::${logEquip}`;
    const data = setupData[equipKey] || {};
    const log = (data.setupLogs || []).find(l => l.id == selectedSetupLogId);
    if (!log) return alert('선택된 일지 항목을 찾을 수 없습니다.');

    log.parts = parts.map(p => `[${p.costType}] ${p.name}`).join(', ');
    setupData[equipKey] = data;
    localStorage.setItem('setup_data', JSON.stringify(setupData));
    renderSetupLogParts(log);

    const ok = await window.syncSetupDataDB(currentPath.site, logEquip, null, data.setupLogs);
    if (!ok) alert('셋업 물품 저장 중 오류가 발생했습니다.');
    if (typeof addSystemLog === 'function') addSystemLog('UPDATE_SETUP_LOG_PARTS', logEquip, `셋업 물품 수정 (ID: ${selectedSetupLogId})`);
}

// 물품 검색 제안박스 (ADMIN 물품 목록에서 코드/물품명 검색, 방향키·Enter 선택 지원)
function setupSetupPartsSearch(input) {
    let box = document.getElementById('setup-parts-suggest');
    if (!box) {
        box = document.createElement('ul');
        box.id = 'setup-parts-suggest';
        box.style.cssText = 'display:none; position:fixed; z-index:2000; list-style:none; margin:0; padding:4px; max-height:240px; overflow-y:auto; background:var(--c-surface); border:1px solid var(--c-border); border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,0.5);';
        document.body.appendChild(box);
    }
    let matches = [];
    let activeIdx = -1;

    const close = () => { box.style.display = 'none'; activeIdx = -1; };
    const place = () => {
        const r = input.getBoundingClientRect();
        box.style.left = `${r.left}px`;
        box.style.top = `${r.bottom + 2}px`;
        box.style.width = `${Math.max(r.width, 220)}px`;
    };
    const addPart = (name) => {
        const log = getSelectedSetupLog();
        if (!log || !name) return;
        const parts = parseSetupParts(log.parts);
        if (parts.some(p => p.name === name)) { alert('이미 추가된 물품입니다.'); return; }
        parts.push({ name, costType: '무상(셋업)' });
        input.value = '';
        close();
        saveSetupLogParts(parts);
    };
    const highlight = () => {
        box.querySelectorAll('li[data-idx]').forEach(li => {
            li.style.background = Number(li.dataset.idx) === activeIdx ? '#1f6feb' : '';
        });
        const cur = box.querySelector(`li[data-idx="${activeIdx}"]`);
        if (cur) cur.scrollIntoView({ block: 'nearest' });
    };
    const render = () => {
        const q = input.value.trim().toLowerCase();
        const keywords = q.split(/\s+/).filter(Boolean);
        const log = getSelectedSetupLog();
        const already = new Set(log ? parseSetupParts(log.parts).map(p => p.name) : []);
        const items = JSON.parse(localStorage.getItem('admin_items')) || [];
        const seen = new Set();
        matches = [];
        items.forEach(m => {
            const name = m.code ? m.code : m.part;
            if (!name || seen.has(name)) return;
            const text = `${m.part || ''} ${m.code || ''}`.toLowerCase();
            if (keywords.length && !keywords.every(kw => text.includes(kw))) return;
            seen.add(name);
            matches.push({ name, sub: (m.code && m.part && m.part !== m.code) ? m.part : '', added: already.has(name) });
        });
        matches = matches.slice(0, 50);
        activeIdx = matches.findIndex(m => !m.added);

        box.innerHTML = matches.length ? matches.map((m, i) => `
            <li data-idx="${i}" style="padding:6px 8px; font-size:12px; border-radius:4px; cursor:${m.added ? 'default' : 'pointer'}; color:${m.added ? 'var(--c-text-faint)' : 'var(--c-text)'}; display:flex; justify-content:space-between; gap:8px;">
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(m.name)}${m.sub ? ` <span style="color:var(--c-text-muted);">${escapeHtml(m.sub)}</span>` : ''}</span>
                ${m.added ? '<span style="flex-shrink:0; font-size:10px;">추가됨</span>' : ''}
            </li>`).join('')
            : '<li style="padding:10px; text-align:center; color:var(--c-text-muted); font-size:12px;">검색 결과가 없습니다.</li>';
        box.querySelectorAll('li[data-idx]').forEach(li => {
            const m = matches[Number(li.dataset.idx)];
            li.onmousedown = (e) => { e.preventDefault(); if (!m.added) addPart(m.name); };
            li.onmouseenter = () => { if (!m.added) { activeIdx = Number(li.dataset.idx); highlight(); } };
        });
        place();
        box.style.display = 'block';
        highlight();
    };

    input.addEventListener('focus', render);
    input.addEventListener('input', render);
    input.addEventListener('blur', () => setTimeout(close, 150));
    input.addEventListener('keydown', (e) => {
        if (box.style.display === 'none') return;
        const move = (step) => {
            if (!matches.length) return;
            let i = activeIdx;
            for (let n = 0; n < matches.length; n++) {
                i = (i + step + matches.length) % matches.length;
                if (!matches[i].added) { activeIdx = i; break; }
            }
            highlight();
        };
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeIdx >= 0 && matches[activeIdx] && !matches[activeIdx].added) addPart(matches[activeIdx].name);
        } else if (e.key === 'Escape') { close(); input.blur(); }
    });
    window.addEventListener('resize', () => { if (box.style.display !== 'none') place(); });
    document.addEventListener('scroll', () => { if (box.style.display !== 'none') place(); }, true);
}

// [추가] 작업 기록 창에서 일지를 수정·삭제한 뒤, 선택된 일지의 작업 내용·셋업 이슈·셋업 물품을 바로 다시 표시
window.reloadSelectedSetupLogPanels = function () {
    if (typeof currentPath === 'undefined' || !currentPath.site || !currentPath.equip) return;
    const memoArea = document.getElementById('setup-log-detail-memo');
    const issueArea = document.getElementById('setup-equip-issue-memo');
    const log = getSelectedSetupLog();
    if (!log) {
        // 선택된 일지가 삭제됨
        selectedSetupLogId = null;
        originalSetupLogMemo = '';
        originalSetupLogIssue = '';
        if (memoArea) memoArea.value = '';
        if (issueArea) issueArea.value = '';
        renderSetupLogParts(null);
        return;
    }
    const memo = log.memo || '';
    const issue = log.specialNote || log.special_note || '';
    if (memoArea) memoArea.value = memo;
    if (issueArea) issueArea.value = issue;
    originalSetupLogMemo = memo;
    originalSetupLogIssue = issue;
    ['btn-save-setup-log-memo', 'btn-save-setup-issue'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) { btn.classList.remove('btn-orange-sm'); btn.classList.add('btn-green-sm'); }
    });
    renderSetupLogParts(log);
};

function saveSetupLogMemo() {
    if (!selectedSetupLogId) return;

    const memoArea = document.getElementById('setup-log-detail-memo');
    const memoContent = memoArea ? memoArea.value : '';

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const logEquip = window.findSetupLogEquip(currentPath.site, currentPath.equip, selectedSetupLogId);
    const equipKey = `${currentPath.site}::${logEquip}`;
    let data = setupData[equipKey] || {};

    const logIndex = (data.setupLogs || []).findIndex(l => l.id == selectedSetupLogId);
    if (logIndex > -1) {
        data.setupLogs[logIndex].memo = memoContent;
        setupData[equipKey] = data;
        localStorage.setItem('setup_data', JSON.stringify(setupData));
        window.syncSetupDataDB(currentPath.site, logEquip, null, data.setupLogs); // [DB 동기화]

        originalSetupLogMemo = memoContent; // 원본 상태 업데이트
        const saveBtn = document.getElementById('btn-save-setup-log-memo');
        if (saveBtn) {
            saveBtn.classList.remove('btn-orange-sm');
            saveBtn.classList.add('btn-green-sm');
        }

        renderSetupLogList();

        if (typeof addSystemLog === 'function') addSystemLog('UPDATE_SETUP_LOG_MEMO', currentPath.equip, '셋업 일지 메모 수정');
    }
}

function deleteSetupLogItem(id) {
    if (!confirm('삭제하시겠습니까?')) return;
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const logEquip = window.findSetupLogEquip(currentPath.site, currentPath.equip, id);
    const equipKey = `${currentPath.site}::${logEquip}`;
    let data = setupData[equipKey] || {};

    if (data.setupLogs) {
        const targetLog = data.setupLogs.find(l => l.id == id);
        data.setupLogs = data.setupLogs.filter(l => l.id != id);

        // [추가] 로그 삭제 후 Task 상태 재계산
        if (targetLog && data.setupDetails && typeof recalculateSetupTaskStatus === 'function') {
            recalculateSetupTaskStatus(data, targetLog.content, currentPath.site, logEquip);
        }

        setupData[equipKey] = data;
        localStorage.setItem('setup_data', JSON.stringify(setupData));
        window.syncSetupDataDB(currentPath.site, logEquip, data.setupDetails, data.setupLogs); // [DB 동기화 변경]

        if (selectedSetupLogId === id) {
            selectedSetupLogId = null;
            originalSetupLogMemo = "";
            originalSetupLogIssue = "";
            if (document.getElementById('setup-log-detail-memo')) document.getElementById('setup-log-detail-memo').value = "";
            if (document.getElementById('setup-equip-issue-memo')) document.getElementById('setup-equip-issue-memo').value = "";
        }
        renderSetupLogList();
        renderSetupDetailList(); // 리스트의 진행률 갱신
        if (typeof renderGanttChart === 'function') renderGanttChart(); // 간트 갱신

        if (typeof addSystemLog === 'function') {
            addSystemLog('DELETE_SETUP_LOG', currentPath.equip, `ID: ${id}`);
        }
    }
}

async function toggleSetupLogEditMode(btn) {
    const card = document.getElementById('setup-log-card');
    if (!card) return;

    if (!isSetupLogEditMode) {
        // [1] 편집 모드 진입: 셋업구분/세부구분 드롭다운, 내용 텍스트 입력창 전환
        isSetupLogEditMode = true;
        card.classList.add('edit-mode');
        if (btn) {
            btn.classList.add('active');
            btn.title = "수정 내용 저장 (클릭 시 저장)";
        }
        renderSetupLogList();
    } else {
        // [2] 톱니바퀴 한 번 더 클릭: 입력된 값들 일괄 저장 및 일반 모드 복귀
        if (!currentPath.site || !currentPath.equip) return;
        const rows = document.querySelectorAll('#setup-log-body tr');
        const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
        const changedEquips = new Set();

        let updatedCount = 0;
        rows.forEach(row => {
            const id = row.getAttribute('data-id');
            const logEquip = row.dataset.equip || currentPath.equip;
            const catSelect = row.querySelector('.edit-cell-category');
            const subcatSelect = row.querySelector('.edit-cell-subcategory');
            const contentInput = row.querySelector('.edit-cell-content');
            const data = setupData[`${currentPath.site}::${logEquip}`];

            if (id && data && data.setupLogs && catSelect && subcatSelect && contentInput) {
                const log = data.setupLogs.find(l => l.id == id);
                if (log) {
                    const newCat = catSelect.value.trim();
                    const newSubcat = subcatSelect.value.trim();
                    const newContent = contentInput.value.trim();

                    if (log.category !== newCat || log.subcategory !== newSubcat || log.content !== newContent) {
                        log.category = newCat;
                        log.subcategory = newSubcat;
                        log.content = newContent;
                        updatedCount++;
                        changedEquips.add(logEquip);

                        // Task 상태 갱신 확인
                        if (data.setupDetails && typeof recalculateSetupTaskStatus === 'function') {
                            recalculateSetupTaskStatus(data, newContent, currentPath.site, logEquip);
                        }
                    }
                }
            }
        });

        localStorage.setItem('setup_data', JSON.stringify(setupData));

        // DB에 즉시 동기화 (수정된 장비만)
        for (const logEquip of changedEquips) {
            const data = setupData[`${currentPath.site}::${logEquip}`];
            await window.syncSetupDataDB(currentPath.site, logEquip, data.setupDetails || null, data.setupLogs);
        }

        if (typeof addSystemLog === 'function') {
            addSystemLog('UPDATE_SETUP_LOG', currentPath.equip, `셋업 일지 일괄 편집 저장 (${updatedCount}건 수정)`);
        }

        isSetupLogEditMode = false;
        card.classList.remove('edit-mode');
        if (btn) {
            btn.classList.remove('active');
            btn.title = "목록 편집";
        }

        renderSetupLogList();
        renderSetupDetailList();
        if (typeof renderGanttChart === 'function') renderGanttChart();

        alert('셋업 일지 수정 사항이 저장되었습니다.');
    }
}
window.toggleSetupLogEditMode = toggleSetupLogEditMode;

function toggleSetupLogEdit(id) {
    const row = document.querySelector(`#setup-log-body tr[data-id='${id}']`);
    if (!row) return;

    // [추가] 셋업 기록 모달 창이 전역으로 존재하면 우선 호출 (인라인 수정 방지)
    if (typeof window.openLogForEditing === 'function') {
        window.openLogForEditing(currentPath.site, window.findSetupLogEquip(currentPath.site, currentPath.equip, id), id);
        return;
    }

    const isEditing = row.classList.contains('editing');
    const editBtn = row.querySelector('.btn-edit');

    if (!isEditing) {
        // 다른 행이 수정 중이면 저장하라는 경고
        if (document.querySelector('#setup-log-body tr.editing')) {
            alert('다른 항목을 먼저 저장해주세요.');
            return;
        }

        row.classList.add('editing');
        editBtn.textContent = '✅';
        editBtn.classList.add('btn-editing-active');

        const dateCell = row.querySelector('.log-date');
        const contentCell = row.querySelector('.log-content');
        const workerCell = row.querySelector('.log-worker');
        const mdCell = row.querySelector('.log-md');

        const currentDate = dateCell.textContent;
        const currentContent = contentCell.textContent;
        const currentWorker = workerCell.textContent;
        const currentMd = mdCell.textContent;

        dateCell.innerHTML = `<input type="date" class="edit-log-date input-edit-cell" value="${escapeHtml(currentDate)}" onclick="event.stopPropagation()">`;

        const select = document.getElementById('setup-log-select').cloneNode(true);
        select.id = '';
        select.className = 'edit-log-content select-edit-log';
        select.value = currentContent;
        select.setAttribute('onclick', 'event.stopPropagation()');
        contentCell.innerHTML = '';
        contentCell.appendChild(select);

        workerCell.innerHTML = `<input type="text" class="edit-log-worker input-edit-cell" value="${escapeHtml(currentWorker)}" placeholder="작업자" spellcheck="false" onclick="event.stopPropagation()">`;
        mdCell.innerHTML = `<input type="number" class="edit-log-md input-edit-cell" value="${escapeHtml(currentMd)}" min="0" step="0.1" onclick="event.stopPropagation()" style="width: 50px; text-align: center;">`;

    } else {
        const newDate = row.querySelector('.edit-log-date').value;
        const newContent = row.querySelector('.edit-log-content').value;
        const newWorker = row.querySelector('.edit-log-worker').value;
        const newMd = row.querySelector('.edit-log-md').value;

        if (!newDate || !newContent || !newWorker) {
            alert('날짜, 작업 내용, 작업자는 필수 항목입니다.');
            return;
        }

        const newData = {
            date: newDate,
            content: newContent,
            worker: newWorker,
            md: newMd || '0'
        };

        updateSetupLogItem(id, newData);

        renderSetupLogList();
    }
}

function updateSetupLogItem(id, newData) {
    if (!currentPath.site || !currentPath.equip) return;
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const logEquip = window.findSetupLogEquip(currentPath.site, currentPath.equip, id);
    const equipKey = `${currentPath.site}::${logEquip}`;
    let data = setupData[equipKey] || {};
    if (!data.setupLogs) return;

    const logIndex = data.setupLogs.findIndex(l => l.id === id);
    if (logIndex > -1) {
        data.setupLogs[logIndex] = { ...data.setupLogs[logIndex], ...newData };
        setupData[equipKey] = data;
        localStorage.setItem('setup_data', JSON.stringify(setupData));
        window.syncSetupDataDB(currentPath.site, logEquip, null, data.setupLogs); // [DB 동기화]
        if (typeof addSystemLog === 'function') {
            addSystemLog('UPDATE_SETUP_LOG', currentPath.equip, `LogID: ${id}`);
        }
    }
}

// 6.4 셋업 리스트 불러오기 모달 (Load Setup List Modal)
function setupSetupLoadListModal() {
    const modal = document.getElementById('setup-load-list-modal');
    const closeBtn = document.getElementById('btn-close-load-list');
    const cancelBtn = document.getElementById('btn-cancel-load-list');
    const confirmBtn = document.getElementById('btn-confirm-load-list');
    const siteSelect = document.getElementById('load-list-site-select');

    if (!modal) return;

    const closeModal = () => modal.style.display = 'none';

    if (closeBtn) closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;

    if (siteSelect) {
        siteSelect.onchange = () => {
            updateLoadListEquipSelect(siteSelect.value);
        };
    }

    if (confirmBtn) {
        confirmBtn.onclick = loadSetupListFromTarget;
    }
}

function openSetupLoadListModal() {
    if (!currentPath.site || !currentPath.equip) return alert('장비를 선택해주세요.');

    const modal = document.getElementById('setup-load-list-modal');
    const siteSelect = document.getElementById('load-list-site-select');
    const equipSelect = document.getElementById('load-list-equip-select');

    if (!modal || !siteSelect) return;

    // Load Sites
    const data = JSON.parse(localStorage.getItem('device_data')) || {};
    siteSelect.innerHTML = '<option value="">사업장 선택</option>';
    Object.keys(data).forEach(site => {
        const option = document.createElement('option');
        option.value = site;
        option.textContent = site;
        siteSelect.appendChild(option);
    });

    equipSelect.innerHTML = '<option value="">장비 선택</option>';
    equipSelect.disabled = true;

    modal.style.display = 'flex';
}

function updateLoadListEquipSelect(site) {
    const equipSelect = document.getElementById('load-list-equip-select');
    equipSelect.innerHTML = '<option value="">장비 선택</option>';
    equipSelect.disabled = !site;

    if (!site) return;

    const data = JSON.parse(localStorage.getItem('device_data')) || {};
    const equips = data[site] ? [...data[site]] : [];
    equips.forEach(equip => {
        const option = document.createElement('option');
        option.value = equip;
        const parts = equip.split('::');
        option.textContent = parts.length > 1 ? `${parts[0]} (${parts[1]})` : parts[0];
        equipSelect.appendChild(option);
    });
}

function loadSetupListFromTarget() {
    const site = document.getElementById('load-list-site-select').value;
    const equip = document.getElementById('load-list-equip-select').value;

    if (!site || !equip) return alert('불러올 장비를 선택해주세요.');

    if (!confirm('현재 작성된 셋업 리스트가 초기화되고 선택한 장비의 리스트로 대체됩니다.\n계속하시겠습니까?')) return;

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const sourceKey = `${site}::${equip}`;
    const sourceData = setupData[sourceKey] || {};
    const sourceDetails = sourceData.setupDetails || [];

    // 현재 장비에 덮어쓰기 (ID는 새로 생성하여 충돌 방지, 상태는 초기화)
    const newDetails = sourceDetails.map((item, index) => ({
        ...item,
        id: Date.now() + index, // 새로운 ID 부여
        completed: false, // 완료 상태 초기화
        date: "", // 완료일 초기화
        startDate: "", // 시작일 초기화
        execStartDate: "", // 실행 시작일 초기화
        delayReason: "" // 지연 사유 초기화
    }));

    const targetKey = `${currentPath.site}::${currentPath.equip}`;
    let targetData = setupData[targetKey] || {};
    targetData.setupDetails = newDetails;
    setupData[targetKey] = targetData;

    localStorage.setItem('setup_data', JSON.stringify(setupData));
    window.syncSetupDataDB(currentPath.site, currentPath.equip, newDetails, null); // [DB 동기화]

    // UI 갱신
    renderSetupDetailList();

    // 불러온 후 자동 저장 및 실행률 갱신
    updateExecutionRate();

    document.getElementById('setup-load-list-modal').style.display = 'none';
    alert('리스트를 불러왔습니다.');
}

// 6.5 셋업 정보 불러오기 모달 (Load Setup Info Modal)
function setupSetupLoadInfoModal() {
    const modal = document.getElementById('setup-load-info-modal');
    const closeBtn = document.getElementById('btn-close-load-info');
    const cancelBtn = document.getElementById('btn-cancel-load-info');
    const confirmBtn = document.getElementById('btn-confirm-load-info');
    const siteSelect = document.getElementById('load-info-site-select');

    if (!modal) return;

    const closeModal = () => modal.style.display = 'none';

    if (closeBtn) closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;

    if (siteSelect) {
        siteSelect.onchange = () => {
            updateLoadInfoEquipSelect(siteSelect.value);
        };
    }

    if (confirmBtn) {
        confirmBtn.onclick = loadSetupInfoFromTarget;
    }
}

function openSetupLoadInfoModal() {
    const modal = document.getElementById('setup-load-info-modal');
    const siteSelect = document.getElementById('load-info-site-select');
    const equipSelect = document.getElementById('load-info-equip-select');

    if (!modal || !siteSelect) return;

    // Load Sites
    const data = JSON.parse(localStorage.getItem('device_data')) || {};
    siteSelect.innerHTML = '<option value="">사업장 선택</option>';
    Object.keys(data).forEach(site => {
        const option = document.createElement('option');
        option.value = site;
        option.textContent = site;
        siteSelect.appendChild(option);
    });

    equipSelect.innerHTML = '<option value="">장비 선택</option>';
    equipSelect.disabled = true;

    modal.style.display = 'flex';
}

function updateLoadInfoEquipSelect(site) {
    const equipSelect = document.getElementById('load-info-equip-select');
    equipSelect.innerHTML = '<option value="">장비 선택</option>';
    equipSelect.disabled = !site;

    if (!site) return;

    const data = JSON.parse(localStorage.getItem('device_data')) || {};
    const equips = data[site] ? [...data[site]] : [];
    equips.forEach(equip => {
        const option = document.createElement('option');
        option.value = equip;
        const parts = equip.split('::');
        option.textContent = parts.length > 1 ? `${parts[0]} (${parts[1]})` : parts[0];
        equipSelect.appendChild(option);
    });
}

function loadSetupInfoFromTarget() {
    const site = document.getElementById('load-info-site-select').value;
    const equip = document.getElementById('load-info-equip-select').value;

    if (!site || !equip) return alert('불러올 장비를 선택해주세요.');

    const sourceKey = `details_${site}_${equip}`;
    const sourceData = JSON.parse(localStorage.getItem(sourceKey)) || {};
    const sourceSetup = sourceData.setup || {};

    // 필드 매핑
    const fields = [
        'manager', 'contact', 'email',
        'custManager', 'custContact', 'custEmail'
    ];

    fields.forEach(field => {
        const el = document.getElementById(`setup-modal-${field}`);
        if (el) el.value = sourceSetup[field] || '';
    });

    document.getElementById('setup-load-info-modal').style.display = 'none';
    alert('정보를 불러왔습니다. 저장 버튼을 눌러 반영해주세요.');
}

// [복구] HOME 셋업 관리로 이동: 선택한 장비의 셋업 진행률이 보이도록 필터 지정
window.moveToGanttView = function () {
    if (!currentPath.site || !currentPath.equip) {
        alert('장비를 선택해주세요.');
        return;
    }

    // 저장되지 않은 변경사항 확인
    if (typeof window.checkUnsavedChanges === 'function' && !window.checkUnsavedChanges()) {
        return;
    }

    // 간트 차트 필터 설정 및 홈 화면 셋업 탭 지정
    const ganttFilter = { site: currentPath.site, equip: currentPath.equip };
    localStorage.setItem('currentGanttFilters', JSON.stringify(ganttFilter));
    localStorage.setItem('lastHomeSection', 'setup');

    // 홈 화면으로 이동
    window.location.href = '/?scrollTo=gantt';
};

/* ==========================================================================
   셋업 일지 CSV 불러오기 (Import) 관련 함수
   컬럼 순서:
   1: 날짜 (date)
   2: 작업내용 (memo)
   3: 특이사항 (specialNote)
   4: 작업자 (worker - "이름, 이름, 이름" 형태 그대로 보존)
   셋업 구분, 세부 구분, 내용은 미입력('') 상태
   ========================================================================== */

/**
 * 셋업 일지 CSV 불러오기 버튼 권한 체크 헬퍼 (최종관리자 superadmin 전용)
 */
function checkSetupCsvImportAuth() {
    const btnImport = document.getElementById('btn-import-setup-log-csv');
    if (!btnImport) return;
    const userRole = sessionStorage.getItem('userRole') || localStorage.getItem('userRole') || (document.body.classList.contains('role-superadmin') ? 'superadmin' : '');
    if (userRole === 'superadmin') {
        btnImport.style.setProperty('display', 'inline-flex', 'important');
    } else {
        btnImport.style.setProperty('display', 'none', 'important');
    }
}
window.checkSetupCsvImportAuth = checkSetupCsvImportAuth;

/**
 * 셋업 일지 CSV 불러오기 버튼 클릭 핸들러 (최종관리자 전용)
 */
function triggerSetupCsvImport() {
    const userRole = sessionStorage.getItem('userRole') || localStorage.getItem('userRole') || (document.body.classList.contains('role-superadmin') ? 'superadmin' : '');
    if (userRole !== 'superadmin') {
        alert('최종관리자 권한이 필요합니다.');
        return;
    }
    if (!currentPath.site || !currentPath.equip) {
        alert('장비를 먼저 선택해주세요.');
        return;
    }
    const fileInput = document.getElementById('setup-csv-file-input');
    if (fileInput) {
        fileInput.value = '';
        fileInput.click();
    }
}
window.triggerSetupCsvImport = triggerSetupCsvImport;

/**
 * CSV 파일 선택 시 인코딩 감지 및 읽기
 */
function handleSetupCsvFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        let content = e.target.result;
        // UTF-8 디코딩 시 한글 깨짐(\uFFFD) 감지 시 EUC-KR로 재시도
        if (content.includes('\uFFFD')) {
            const retryReader = new FileReader();
            retryReader.onload = (retryEvent) => {
                processSetupCsv(retryEvent.target.result);
            };
            retryReader.readAsText(file, 'EUC-KR');
        } else {
            processSetupCsv(content);
        }
    };
    reader.readAsText(file, 'UTF-8');
}
window.handleSetupCsvFile = handleSetupCsvFile;

/**
 * CSV 파서 헬퍼 (큰따옴표 안의 쉼표 및 개행 처리)
 */
function parseSetupCsvText(text) {
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let insideQuotes = false;

    if (text.charCodeAt(0) === 0xFEFF) {
        text = text.slice(1);
    }

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const nextChar = text[i + 1];

        if (char === '"') {
            if (insideQuotes && nextChar === '"') {
                currentField += '"';
                i++;
            } else {
                insideQuotes = !insideQuotes;
            }
        } else if (char === ',' && !insideQuotes) {
            currentRow.push(currentField.trim());
            currentField = '';
        } else if ((char === '\r' || char === '\n') && !insideQuotes) {
            if (char === '\r' && nextChar === '\n') i++;
            currentRow.push(currentField.trim());
            if (currentRow.some(f => f !== '')) {
                rows.push(currentRow);
            }
            currentRow = [];
            currentField = '';
        } else {
            currentField += char;
        }
    }
    if (currentField || currentRow.length > 0) {
        currentRow.push(currentField.trim());
        if (currentRow.some(f => f !== '')) {
            rows.push(currentRow);
        }
    }
    return rows;
}

/**
 * 날짜 문자열 YYYY-MM-DD 표준화 헬퍼
 */
function normalizeCsvDate(val) {
    if (!val) return '';
    let str = String(val).trim().replace(/\s+/g, '');
    str = str.replace(/[./]/g, '-');
    const parts = str.split('-');
    if (parts.length === 3) {
        let y = parts[0];
        let m = parts[1].padStart(2, '0');
        let d = parts[2].padStart(2, '0');
        if (y.length === 2) {
            y = (Number(y) > 50 ? '19' : '20') + y;
        }
        return `${y}-${m}-${d}`;
    }
    return val.trim();
}

/**
 * CSV 텍스트 파싱 및 셋업 일지 반영
 */
function processSetupCsv(csvText) {
    if (!csvText || !csvText.trim()) {
        alert('CSV 파일 내용이 비어 있습니다.');
        return;
    }
    if (!currentPath.site || !currentPath.equip) {
        alert('장비를 먼저 선택해주세요.');
        return;
    }

    const rows = parseSetupCsvText(csvText);
    if (!rows || rows.length === 0) {
        alert('유효한 데이터 행을 찾을 수 없습니다.');
        return;
    }

    // 헤더 행 감지 (기본 매핑: 0: 날짜, 1: 작업내용, 2: 특이사항, 3: 작업자)
    let startRowIdx = 0;
    const firstRow = rows[0];
    let colIdxDate = 0;
    let colIdxMemo = 1;
    let colIdxNote = 2;
    let colIdxWorker = 3;

    const isHeader = firstRow.some(cell => {
        const c = String(cell || '').trim().toLowerCase().replace(/\s+/g, '');
        return ['날짜', '일자', 'date', '작업내용', '내용', 'memo', '특이사항', '특이', '비고', 'note', '작업자', 'worker'].includes(c);
    });

    if (isHeader) {
        startRowIdx = 1;
        firstRow.forEach((cell, idx) => {
            const c = String(cell || '').trim().toLowerCase().replace(/\s+/g, '');
            if (c.includes('날짜') || c.includes('일자') || c === 'date') colIdxDate = idx;
            else if (c.includes('작업내용') || c === 'memo' || c.includes('내용')) colIdxMemo = idx;
            else if (c.includes('특이') || c.includes('비고') || c.includes('note')) colIdxNote = idx;
            else if (c.includes('작업자') || c.includes('worker') || c.includes('담당자')) colIdxWorker = idx;
        });
    }

    const newLogs = [];
    const baseTimestamp = Date.now();

    for (let i = startRowIdx; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length === 0) continue;

        const rawDate = r[colIdxDate] !== undefined ? String(r[colIdxDate]) : '';
        const rawMemo = r[colIdxMemo] !== undefined ? String(r[colIdxMemo]) : '';
        const rawNote = r[colIdxNote] !== undefined ? String(r[colIdxNote]) : '';
        const rawWorker = r[colIdxWorker] !== undefined ? String(r[colIdxWorker]) : '';

        // 날짜, 메모, 특이사항, 작업자 모두 비어있는 행은 건너뜀
        if (!rawDate.trim() && !rawMemo.trim() && !rawNote.trim() && !rawWorker.trim()) {
            continue;
        }

        const dateVal = normalizeCsvDate(rawDate);
        const memoVal = rawMemo.trim();
        const noteVal = rawNote.trim();
        const workerVal = rawWorker.trim(); // "이름, 이름, 이름" 형태 보존

        // [공수 계산] 작업자 수에 맞춰 공수(MD) 자동 계산 (1명이면 1, 2명이면 2 등)
        let mdVal = '0';
        if (workerVal) {
            const workers = workerVal.split(/[,/\n]+/).map(w => w.trim()).filter(Boolean);
            mdVal = workers.length > 0 ? String(workers.length) : '0';
        }

        newLogs.push({
            id: baseTimestamp + i,
            date: dateVal,
            category: '',       // 미입력 상태
            subcategory: '',    // 미입력 상태
            content: '',        // 미입력 상태
            worker: workerVal,  // 그대로 입력
            company: '위드텍',
            memo: memoVal,      // 작업내용
            specialNote: noteVal,   // [특이사항] 각 리스트마다 개별 기록
            special_note: noteVal,  // [특이사항] 각 리스트마다 개별 기록
            md: mdVal,              // 작업자 수 기반 공수
            parts: ''
        });
    }

    if (newLogs.length === 0) {
        alert('CSV 파일에서 불러올 수 있는 데이터가 없습니다.');
        return;
    }

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const equipKey = `${currentPath.site}::${currentPath.equip}`;
    let data = setupData[equipKey] || {};
    if (!data.setupLogs) data.setupLogs = [];

    const existingCount = data.setupLogs.length;
    let shouldAppend = true;

    if (existingCount > 0) {
        const userChoice = confirm(
            `[${currentPath.site} > ${currentPath.equip}]\n` +
            `현재 등록된 셋업 일지가 ${existingCount}건 있습니다.\n\n` +
            `• [확인]: 기존 일지 뒤에 CSV(${newLogs.length}건) 추가\n` +
            `• [취소]: 기존 일지를 모두 지우고 CSV(${newLogs.length}건)로 새로 대체`
        );
        shouldAppend = userChoice;
    }

    if (shouldAppend) {
        data.setupLogs = data.setupLogs.concat(newLogs);
    } else {
        data.setupLogs = newLogs;
    }

    setupData[equipKey] = data;
    localStorage.setItem('setup_data', JSON.stringify(setupData));

    // 1. 셋업 일지 DB에 즉시 100% 동기화 (각 로그의 memo 및 special_note 포함)
    window.syncSetupDataDB(currentPath.site, currentPath.equip, data.setupDetails || null, data.setupLogs);

    renderSetupLogList();
    if (newLogs.length > 0) {
        // 첫 번째 불러온 로그 항목 선택하여 화면에 작업내용 및 특이사항 즉시 표출
        selectSetupLog(newLogs[0].id);
    } else {
        renderSetupIssue();
    }
    alert(`CSV 셋업 일지 ${newLogs.length}건이 성공적으로 반영되었습니다.\n(작업내용 및 특이사항이 각 일지 항목별로 개별 기록되었습니다.)`);
}
window.processSetupCsv = processSetupCsv;

// [추가] 모바일: [HOME 이동] 버튼을 셋업 진행률 제목 줄의 [작업 등록] 왼쪽으로 옮김 (PC에서는 경로 옆 그대로)
(function () {
    const mq = window.matchMedia('(max-width: 950px)');
    const placeHomeMoveBtn = () => {
        const btn = document.querySelector('.btn-gantt-move');
        const regBtn = document.getElementById('btn-setup-register-task');
        const breadcrumb = document.getElementById('current-path');
        if (!btn || !regBtn || !breadcrumb) return;
        if (mq.matches) regBtn.parentNode.insertBefore(btn, regBtn);
        else breadcrumb.after(btn);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', placeHomeMoveBtn);
    else placeHomeMoveBtn();
    mq.addEventListener('change', placeHomeMoveBtn);
})();
