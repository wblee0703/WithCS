/* ==========================================================================
   1. 전역 변수 및 공통 헬퍼 함수 (Globals & Helpers)
   ========================================================================== */
let selectedSiteFilter = null;
let selectedEquipFilter = null;
let selectedSerialFilter = null;
let currentGanttFilters = { site: '', equip: '' };
let setupDashboardFilter = { site: '', equip: '' };
let isFirstLoad = true;
let equipDetailSearchKeyword = ''; // [추가] 장비 정보 리스트 내부 검색어
let setupEquipDetailSearchKeyword = ''; // [추가] 셋업 장비 정보 리스트 내부 검색어

// [공통 헬퍼] 사업장 그룹화 이름 반환
window.getSiteGroupName = function (siteName) {
    try {
        const metaKey = `site_meta_${siteName}`;
        const metaData = JSON.parse(localStorage.getItem(metaKey));
        if (metaData && metaData.group) {
            return metaData.group;
        }
    } catch (e) { }

    return '기타사업장';
};

window.getSiteColor = function (siteName) {
    if (!siteName || siteName === '전체') return '#6e7681';

    // 그룹명에 대한 명시적 색상 반환
    if (siteName === 'SEC') return '#034EA2';
    if (siteName === 'SKH 이천') return '#eb371f';
    if (siteName === 'SKH 청주') return '#F37021';
    if (siteName === 'SCS 서안') return '#0096D6';
    if (siteName === 'SKH 우시') return '#d29922';
    if (siteName === '기타 해외') return '#00a8a8';
    if (siteName === '개발') return '#db61a2';
    if (siteName === '기타') return '#1b7c83';
    if (siteName === '기타사업장') return '#8957e5';

    const nameUpper = siteName.toUpperCase();
    if (nameUpper.includes('SKH')) return '#F37021'; // 주황색 (Orange)
    if (nameUpper.includes('SEC')) return '#034EA2'; // 파란색 (Blue)
    if (nameUpper.includes('ENF')) return '#0096D6'; // 밝은 파란색 (Light Blue)
    if (nameUpper.includes('ONSEMI')) return '#1D3546'; // 진한 파란색 (Dark Blue)
    if (nameUpper.includes('LG')) return '#6B6B6B'; // 회색 (Gray)

    const colors = [
        '#1f6feb', '#238636', '#d29922', '#8957e5', '#da3633',
        '#f0883e', '#3fb950', '#a371f7', '#9e6a03', '#1b7c83', '#6e40c9'
    ];
    let hash = 0;
    for (let i = 0; i < siteName.length; i++) {
        hash = siteName.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
};

window.getSiteGradient = function (siteName) {
    if (!siteName || siteName === '전체') return 'linear-gradient(to top, #6e7681, #8b949e)';

    if (siteName === 'SEC') return 'linear-gradient(to top, #034EA2, #4a8eff)';
    if (siteName === 'SKH 이천') return 'linear-gradient(to top, #eb371f, #ff7b72)';
    if (siteName === 'SKH 청주') return 'linear-gradient(to top, #F37021, #ff9e66)';
    if (siteName === 'SCS 서안') return 'linear-gradient(to top, #0096D6, #66c2ff)';
    if (siteName === 'SKH 우시') return 'linear-gradient(to top, #d29922, #e3b341)';
    if (siteName === '기타 해외') return 'linear-gradient(to top, #00a8a8, #33d1d1)';
    if (siteName === '개발') return 'linear-gradient(to top, #db61a2, #f778ba)';
    if (siteName === '기타') return 'linear-gradient(to top, #1b7c83, #3fb950)';
    if (siteName === '기타사업장') return 'linear-gradient(to top, #8957e5, #a371f7)';

    const color = window.getSiteColor(siteName);
    return `linear-gradient(to top, ${color}, #8b949e)`;
};

// [공통 헬퍼] 대시보드 데이터 로드
function getDashboardData() {
    let deviceData = JSON.parse(localStorage.getItem('device_data')) || {};
    let baseData = (typeof storageData !== 'undefined' && Object.keys(storageData).length > 0) ? storageData : deviceData;
    return baseData.equipments ? baseData.equipments : baseData;
}

// [공통 헬퍼] 장비 표시 이름(시리얼, 고객사 장비명 포함) 포맷팅
window.formatEquipDisplayInfo = function formatEquipDisplayInfo(site, equipKey, equipmentModels = null) {
    const parts = equipKey.split('::');
    const name = parts[0];
    const serial = parts.length > 1 ? parts[1] : '';
    const custEquipNameFromKey = parts.length > 2 ? parts[2] : '';

    if (!equipmentModels) equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const matchedModel = equipmentModels.find(m => m.name === name);
    const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;

    const detailData = JSON.parse(localStorage.getItem(`details_${site}_${equipKey}`)) || {};
    const custEquipName = custEquipNameFromKey || ((detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : '');

    let subInfo = '';
    if (custEquipName) {
        subInfo = `[${escapeHtml(custEquipName)}]`;
    } else if (serial) {
        subInfo = `[${escapeHtml(serial)}]`;
    }

    const mainInfo = `${escapeHtml(site)} > ${escapeHtml(displayName)}`;

    return {
        name: displayName,
        serial: serial,
        custEquipName: custEquipName,
        subInfo: subInfo,
        mainInfo: mainInfo,
        fullTitle: `${mainInfo} ${subInfo}`.replace(/<[^>]*>?/gm, '').trim(),
        displayEquip: subInfo ? `${displayName} ${subInfo}` : displayName
    };
}

// [공통 헬퍼] 대시보드 도넛 차트 및 리스트 렌더링 (코드 중복 제거 및 분리 관리용)
window.renderSharedStatusChart = function (options) {
    const {
        chartId, listId, centerTextId, centerLabel, centerValue,
        stats, totalCount, activeFilter, colorResolver,
        onItemClick, onAllClick, emptyMsg
    } = options;

    const chartEl = document.getElementById(chartId);
    const listEl = document.getElementById(listId);
    const centerText = document.getElementById(centerTextId);

    if (!listEl) return;
    listEl.innerHTML = '';

    if (totalCount === 0) {
        if (chartEl) {
            chartEl.style.background = '';
            if (centerText) centerText.innerHTML = `<div class="chart-center-label">${centerLabel}</div><div class="chart-center-value">0</div>`;
        }
        listEl.innerHTML = `<li class="list-empty-msg">${emptyMsg || '데이터 없음'}</li>`;
        return;
    }

    let gradientStr = '';
    let currentDeg = 0;
    const sortedStats = [...stats].sort((a, b) => b.count - a.count);

    const allLi = document.createElement('li');
    allLi.className = 'status-list-item';
    if (!activeFilter) allLi.classList.add('active');
    allLi.innerHTML = `<span class="status-color status-color-all"></span><span class="status-name">전체</span><span class="status-count">${totalCount}</span>`;
    allLi.onclick = onAllClick;
    listEl.appendChild(allLi);

    sortedStats.forEach((stat, index) => {
        let color = typeof colorResolver === 'function' ? colorResolver(stat.name, index) : colorResolver[index % colorResolver.length];
        const deg = (stat.count / totalCount) * 360;
        gradientStr += `${color} ${currentDeg}deg ${currentDeg + deg}deg, `;
        currentDeg += deg;

        const li = document.createElement('li');
        li.className = 'status-list-item';
        if (activeFilter === stat.name) li.classList.add('active');
        li.innerHTML = `<span class="status-color" style="background-color: ${color};"></span><span class="status-name" title="${escapeHtml(stat.name)}">${escapeHtml(stat.name)}</span><span class="status-count">${stat.count}</span>`;
        li.onclick = () => onItemClick(stat.name);
        listEl.appendChild(li);
    });

    if (chartEl) {
        chartEl.style.background = `conic-gradient(${gradientStr.slice(0, -2)})`;
        if (centerText) centerText.innerHTML = `<div class="chart-center-label">${centerLabel}</div><div class="chart-center-value">${centerValue}</div>`;
    }
};

/* ==========================================================================
   2. 초기화 및 이벤트 리스너 (Initialization)
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
    const initDashboard = () => {
        updateHomeDashboard();

        // [추가] 장비 이관 팝업 및 버튼 초기화 (HOME 화면용)
        if (typeof window.setupEquipTransferModal === 'function') {
            window.setupEquipTransferModal();
        }
    };
    if (window.isDataLoaded) initDashboard();
    else window.addEventListener('DataLoaded', initDashboard);

    // [추가] 장비 정보 리스트 정적 검색창 이벤트 바인딩
    const equipDetailSearchInput = document.getElementById('equip-detail-search-input');
    if (equipDetailSearchInput) {
        equipDetailSearchInput.addEventListener('input', (e) => {
            equipDetailSearchKeyword = e.target.value.trim().toLowerCase();
            renderEquipDetailList(getDashboardData());
        });
    }

    // [추가] 셋업 장비 정보 리스트 정적 검색창 이벤트 바인딩
    const setupEquipDetailSearchInput = document.getElementById('setup-equip-detail-search-input');
    if (setupEquipDetailSearchInput) {
        setupEquipDetailSearchInput.addEventListener('input', (e) => {
            setupEquipDetailSearchKeyword = e.target.value.trim().toLowerCase();
            updateSetupDashboard(); // 검색어 입력 시 셋업 대시보드 리스트 즉시 리프레시
        });
    }

    // [수정] 정적으로 분리된 셋업 이력 버튼에 이벤트 직접 연결
    const btnGanttHistory = document.getElementById('btn-gantt-history');
    if (btnGanttHistory) {
        btnGanttHistory.addEventListener('click', () => {
            const site = currentGanttFilters.site || setupDashboardFilter.site;
            const equip = currentGanttFilters.equip;
            if (!site || !equip) {
                alert('장비를 먼저 선택해주세요.');
                return;
            }
            if (typeof openSetupHistoryModal === 'function') openSetupHistoryModal(site, equip);
        });
    }
});

/* ==========================================================================
   3. 네비게이션 및 뷰 전환 (Navigation & View Switching)
   ========================================================================== */
// [공통 헬퍼] 필터 기반 페이지 이동 로직
function navigateWithFilters(targetPage, savedPathKey, targetSite, targetEquipName, targetSerial) {
    const data = getDashboardData();
    let site = Array.isArray(targetSite) ? (targetSite.length > 0 ? targetSite[0] : '') : targetSite;
    let serial = targetSerial;
    let equipName = targetEquipName;

    const searchInputId = targetPage.includes('setup') ? 'gantt-search' : 'calendar-search';
    const searchInput = document.getElementById(searchInputId);
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : '';

    if (keyword && !targetSerial) {
        for (const s in data) {
            if (site && s !== site) continue;
            const equips = data[s];
            if (equips) {
                const found = equips.find(e => e.toLowerCase().includes(keyword));
                if (found) {
                    site = s;
                    serial = found;
                    break;
                }
            }
        }
    }

    let fullEquipName = '';
    if (serial) {
        fullEquipName = serial;
        if (!site) {
            for (const s in data) {
                if (data[s] && data[s].includes(fullEquipName)) { site = s; break; }
            }
        }
    } else if (site && equipName) {
        if (data[site]) {
            const found = data[site].find(e => e.split('::')[0] === equipName);
            if (found) fullEquipName = found;
        }
    }

    if (site && fullEquipName) {
        location.href = `${targetPage}?site=${encodeURIComponent(site)}&equip=${encodeURIComponent(fullEquipName)}`;
    } else if (site) {
        location.href = `${targetPage}?site=${encodeURIComponent(site)}`;
    } else {
        try {
            const lastState = JSON.parse(localStorage.getItem(savedPathKey) || sessionStorage.getItem(savedPathKey));
            if (lastState && lastState.site && lastState.equip) {
                location.href = `${targetPage}?site=${encodeURIComponent(lastState.site)}&equip=${encodeURIComponent(lastState.equip)}`;
                return;
            }
        } catch (e) { }
        location.href = targetPage;
    }
}

function goToSetupPage() {
    // 간트 뷰에서 검색 중인 장비가 있다면 가장 우선적으로 적용하도록 변경
    let targetSite = currentGanttFilters.site || setupDashboardFilter.site;
    let targetSerial = currentGanttFilters.equip;
    let targetEquipName = targetSerial ? '' : setupDashboardFilter.equip;
    navigateWithFilters('/setup', 'lastSetupPath', targetSite, targetEquipName, targetSerial);
}

function goToMaintenancePage() {
    let targetSite = currentSearchFilters.site || selectedSiteFilter;
    let targetEquipName = selectedEquipFilter;
    let targetSerial = currentSearchFilters.equip || selectedSerialFilter;
    navigateWithFilters('/maintenance', 'lastMaintPath', targetSite, targetEquipName, targetSerial);
}

function showHomeSection(type) {
    const menuContainer = document.querySelector('.home-menu-container');
    const setupSec = document.getElementById('section-setup');
    const maintSec = document.getElementById('section-maint');
    const integratedSec = document.getElementById('section-integrated');

    let isAlreadyActive = false;
    if (type === 'setup' && document.querySelector('.btn-setup.active')) isAlreadyActive = true;
    if (type === 'maint' && document.querySelector('.btn-maint.active')) isAlreadyActive = true;
    if (type === 'integrated' && document.querySelector('.btn-integrated.active')) isAlreadyActive = true;

    if (isAlreadyActive && menuContainer && menuContainer.classList.contains('compact')) {
        menuContainer.classList.toggle('expanded');
        return; // 섹션 전환 로직 실행 중단
    }
    if (menuContainer) menuContainer.classList.remove('expanded'); // 다른 섹션 선택 시 메뉴 접기

    const btnSetup = document.querySelector('.btn-setup');
    const btnMaint = document.querySelector('.btn-maint');
    const btnIntegrated = document.querySelector('.btn-integrated');
    if (btnSetup) btnSetup.classList.remove('active');
    if (btnMaint) btnMaint.classList.remove('active');
    if (btnIntegrated) btnIntegrated.classList.remove('active');

    // 메뉴 컨테이너를 컴팩트 모드로 전환 (애니메이션 효과)
    if (menuContainer) menuContainer.classList.add('compact');
    localStorage.setItem('lastHomeSection', type);

    if (type === 'setup') {
        if (btnSetup) btnSetup.classList.add('active');
        if (setupSec) setupSec.style.display = 'flex';
        if (maintSec) maintSec.style.display = 'none';
        if (integratedSec) integratedSec.style.display = 'none';
        if (typeof renderGanttChart === 'function') renderGanttChart();
    } else if (type === 'maint') {
        if (btnMaint) btnMaint.classList.add('active');
        if (setupSec) setupSec.style.display = 'none';
        if (maintSec) maintSec.style.display = 'flex';
        if (integratedSec) integratedSec.style.display = 'none';
        if (typeof renderCalendar === 'function') renderCalendar();
    } else if (type === 'integrated') {
        if (btnIntegrated) btnIntegrated.classList.add('active');
        if (setupSec) setupSec.style.display = 'none';
        if (maintSec) maintSec.style.display = 'none';
        if (integratedSec) integratedSec.style.display = 'flex';
        if (typeof updateIntegratedDashboard === 'function') updateIntegratedDashboard();
    }
}

/* ==========================================================================
   4. 대시보드 로직 (Dashboard Logic)
   ========================================================================== */
// [추가] 로그인 직후 소속 기준 사업장 필터를 다시 적용하도록 초기 상태로 되돌림
window.resetHomeDashboardInit = function () {
    isFirstLoad = true;
};

function updateHomeDashboard() {
    if (isFirstLoad) {
        const lastSection = localStorage.getItem('lastHomeSection');
        const rawUserSite = sessionStorage.getItem('user_site') || sessionStorage.getItem('userSite') || (window.currentUser && window.currentUser.site) || '';

        let userSiteFilter = null;
        // [추가] 소속 기준 사업장 자동 필터 (계정 사업장 설정보다 우선)
        const deptSiteGroup = window.getSiteByDepartment ? window.getSiteByDepartment(sessionStorage.getItem('userDepartment')) : '';
        if (deptSiteGroup) {
            userSiteFilter = deptSiteGroup;
        } else if (rawUserSite && rawUserSite !== '전체' && rawUserSite !== '구분없음' && rawUserSite !== 'None' && rawUserSite !== 'null') {
            userSiteFilter = window.getSiteGroupName ? window.getSiteGroupName(rawUserSite) : rawUserSite;
        }

        try {
            const savedMaintFilter = JSON.parse(localStorage.getItem('maintDashboardFilter'));
            if (savedMaintFilter && savedMaintFilter.site) {
                selectedSiteFilter = savedMaintFilter.site;
                selectedEquipFilter = savedMaintFilter.equip;
                selectedSerialFilter = savedMaintFilter.serial;
                if (savedMaintFilter.search) currentSearchFilters = savedMaintFilter.search;
            } else if (userSiteFilter) {
                selectedSiteFilter = userSiteFilter;
                selectedEquipFilter = null;
                selectedSerialFilter = null;
                currentSearchFilters = { site: userSiteFilter, equip: '' };
            } else {
                selectedSiteFilter = null;
                selectedEquipFilter = null;
                selectedSerialFilter = null;
                currentSearchFilters = { site: '', equip: '' };
            }
        } catch (e) { console.error("Failed to restore filters", e); }

        // [추가] 셋업 진행률 선택 장비 복원 (Setup 화면 [HOME 이동] 또는 마지막으로 본 장비)
        try {
            const savedGantt = JSON.parse(localStorage.getItem('currentGanttFilters'));
            if (savedGantt && savedGantt.site && savedGantt.equip) {
                currentGanttFilters = { site: savedGantt.site, equip: savedGantt.equip };
            }
        } catch (e) { console.error("Failed to restore gantt filter", e); }

        // [수정] 마지막으로 본 섹션이 유효하면 해당 섹션을, 없으면 '통합 현황'을 기본으로 표시
        if (lastSection && document.querySelector(`.btn-${lastSection}`)) {
            showHomeSection(lastSection);
        } else {
            showHomeSection('integrated');
        }
        isFirstLoad = false;
    }

    updateMaintenanceDashboard();
    updateSetupDashboard();

    // [추가] 서버 데이터 비동기 로드 완료(갱신) 시, 
    // 통합 관리 대시보드도 최신 데이터로 리프레시하도록 호출하여 빈 화면 버그를 해결합니다.
    if (typeof updateIntegratedDashboard === 'function') {
        updateIntegratedDashboard();
    }

    const urlParams = new URLSearchParams(window.location.search);
    const scrollToTarget = urlParams.get('scrollTo');
    if (scrollToTarget) {
        setTimeout(() => {
            let targetEl = null;
            if (scrollToTarget === 'gantt') targetEl = document.getElementById('gantt-chart-area');
            else if (scrollToTarget === 'calendar') targetEl = document.querySelector('.calendar-container');

            if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({ path: newUrl }, '', newUrl);
        }, 200);
    }
}

function saveMaintFilters() {
    const maintFilters = {
        site: selectedSiteFilter,
        equip: selectedEquipFilter,
        serial: selectedSerialFilter,
        search: currentSearchFilters
    };
    localStorage.setItem('maintDashboardFilter', JSON.stringify(maintFilters));
}

/* ==========================================================================
   5. 운영 관리 현황 대시보드 (Maintenance Dashboard)
   ========================================================================== */
function updateMaintenanceDashboard() {
    const data = getDashboardData();

    let totalEquip = 0;
    const siteStats = [];
    const groupCounts = {};

    if (data) {
        Object.keys(data).forEach(site => {
            const list = data[site] ? data[site].filter(e => {
                if (e.startsWith('기타(ETC)')) return false;
                const dKey = `details_${site}_${e}`;
                const dData = JSON.parse(localStorage.getItem(dKey));
                const eqStatus = (dData && dData.setup && dData.setup.equipStatus) ? dData.setup.equipStatus : '';
                return eqStatus !== '폐기 장비';
            }) : [];
            const count = list.length;
            if (count > 0) {
                const groupName = window.getSiteGroupName(site);
                groupCounts[groupName] = (groupCounts[groupName] || 0) + count;
                totalEquip += count;
            }
        });

        // 지정된 우선순위대로 정렬
        const order = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
        order.forEach(name => {
            if (groupCounts[name]) siteStats.push({ name: name, count: groupCounts[name] });
        });
        Object.keys(groupCounts).forEach(name => {
            if (!order.includes(name)) siteStats.push({ name: name, count: groupCounts[name] });
        });
    }

    const equipCountsForChart = {};
    let totalEquipForChart = 0;
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    if (selectedSiteFilter) {
        Object.keys(data).forEach(site => {
            if (window.getSiteGroupName(site) === selectedSiteFilter) {
                const list = data[site];
                if (list && Array.isArray(list)) {
                    list.forEach(item => {
                        if (item.startsWith('기타(ETC)')) return;
                        const dKey = `details_${site}_${item}`;
                        const dData = JSON.parse(localStorage.getItem(dKey));
                        const eqStatus = (dData && dData.setup && dData.setup.equipStatus) ? dData.setup.equipStatus : '';
                        if (eqStatus === '폐기 장비') return;

                        totalEquipForChart++;
                        const name = item.split('::')[0];
                        const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
                        const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
                        equipCountsForChart[displayName] = (equipCountsForChart[displayName] || 0) + 1;
                    });
                }
            }
        });
    } else {
        Object.keys(data).forEach(site => {
            const list = data[site];
            if (list && Array.isArray(list)) {
                list.forEach(item => {
                    if (item.startsWith('기타(ETC)')) return;
                    const dKey = `details_${site}_${item}`;
                    const dData = JSON.parse(localStorage.getItem(dKey));
                    const eqStatus = (dData && dData.setup && dData.setup.equipStatus) ? dData.setup.equipStatus : '';
                    if (eqStatus === '폐기 장비') return;

                    totalEquipForChart++;
                    const name = item.split('::')[0];
                    const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
                    const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
                    equipCountsForChart[displayName] = (equipCountsForChart[displayName] || 0) + 1;
                });
            }
        });
    }

    const equipStats = Object.keys(equipCountsForChart).map(key => ({ name: key, count: equipCountsForChart[key] }));

    renderSiteStatus(siteStats, totalEquip, data);
    renderEquipChart(equipStats, totalEquipForChart, data);
    renderEquipDetailList(data);
    renderUpcomingList(data);

    setTimeout(window.restructureHomeMaintenance, 50);
}

function renderSiteStatus(siteStats, totalEquip, allData) {
    window.renderSharedStatusChart({
        chartId: 'site-status-chart',
        listId: 'site-status-list',
        centerTextId: 'site-chart-center',
        centerLabel: 'Site',
        centerValue: siteStats.length,
        stats: siteStats,
        totalCount: totalEquip,
        activeFilter: selectedSiteFilter,
        colorResolver: (name) => window.getSiteColor(name),
        onAllClick: () => {
            selectedSiteFilter = null;
            selectedEquipFilter = null;
            selectedSerialFilter = null;
            currentSearchFilters = { site: '', equip: '' };
            saveMaintFilters();
            updateMaintenanceDashboard();
            renderCalendar();
        },
        onItemClick: (name) => {
            selectedSiteFilter = (selectedSiteFilter === name) ? null : name;
            currentSearchFilters.site = selectedSiteFilter || '';
            selectedEquipFilter = null;
            selectedSerialFilter = null;
            currentSearchFilters.equip = '';
            saveMaintFilters();
            updateMaintenanceDashboard();
            renderCalendar();
        },
        emptyMsg: '데이터 없음'
    });
}

function renderEquipChart(equipStats, totalEquip, allData) {
    const colors = ['#a371f7', '#f0883e', '#3fb950', '#da3633', '#8957e5', '#d29922', '#238636', '#1f6feb'];
    window.renderSharedStatusChart({
        chartId: 'equip-status-chart',
        listId: 'equip-status-list',
        centerTextId: 'equip-chart-center',
        centerLabel: 'Equip',
        centerValue: totalEquip,
        stats: equipStats,
        totalCount: totalEquip,
        activeFilter: selectedEquipFilter,
        colorResolver: colors,
        onAllClick: () => {
            selectedEquipFilter = null;
            selectedSerialFilter = null;
            currentSearchFilters.equip = '';
            saveMaintFilters();
            updateMaintenanceDashboard();
            renderCalendar();
        },
        onItemClick: (name) => {
            selectedEquipFilter = (selectedEquipFilter === name) ? null : name;
            currentSearchFilters.equip = selectedEquipFilter || '';
            selectedSerialFilter = null;
            saveMaintFilters();
            updateMaintenanceDashboard();
            renderCalendar();
        },
        emptyMsg: '데이터 없음'
    });
}

function renderEquipDetailList(data) {
    const listEl = document.getElementById('equip-detail-list');
    if (!listEl) return;

    listEl.innerHTML = '';

    let items = [];
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    if (data) {
        Object.keys(data).forEach(site => {
            if (selectedSiteFilter && window.getSiteGroupName(site) !== selectedSiteFilter) return;
            if (data[site]) {
                data[site].forEach(equip => {
                    if (equip.startsWith('기타(ETC)')) return;
                    const dKey = `details_${site}_${equip}`;
                    const dData = JSON.parse(localStorage.getItem(dKey));
                    const eqStatus = (dData && dData.setup && dData.setup.equipStatus) ? dData.setup.equipStatus : '';
                    if (eqStatus === '폐기 장비') return;

                    const name = equip.split('::')[0];
                    const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
                    const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
                    if (selectedEquipFilter && displayName !== selectedEquipFilter) return;
                    items.push({ site, equip });
                });
            }
        });
    }

    // [추가] 검색어 필터링 적용 (텍스트 매칭)
    if (equipDetailSearchKeyword) {
        items = items.filter(item => {
            const info = formatEquipDisplayInfo(item.site, item.equip, equipmentModels);
            const searchStr = `${info.mainInfo} ${info.subInfo} ${item.equip}`.toLowerCase();
            return searchStr.includes(equipDetailSearchKeyword);
        });
    }

    if (items.length === 0) {
        listEl.innerHTML = '<li class="list-empty-msg">데이터 없음</li>';
        return;
    }

    items.forEach(item => {
        const info = formatEquipDisplayInfo(item.site, item.equip, equipmentModels);
        const li = document.createElement('li');
        li.className = 'status-list-item';
        if (selectedSerialFilter === item.equip) {
            li.classList.add('active');
        }

        li.innerHTML = `
            <span class="status-color equip-bar"></span>
            <div style="flex: 1; display: flex; align-items: center; min-width: 0;">
                <span class="status-name" title="${info.fullTitle}" style="margin-right: 0;">${info.mainInfo}${info.subInfo ? `<span class="equip-serial">${info.subInfo}</span>` : ''}</span>
            </div>
            <button class="btn-shortcut" style="margin-left: 10px;">이동</button>
        `;
        li.onclick = () => {
            if (selectedSerialFilter === item.equip) {
                selectedSerialFilter = null;
                currentSearchFilters.site = '';
                currentSearchFilters.equip = '';
            } else {
                selectedSerialFilter = item.equip;
                currentSearchFilters.site = item.site;
                currentSearchFilters.equip = item.equip;
            }
            saveMaintFilters();
            updateMaintenanceDashboard();
            renderCalendar();
        };

        const btn = li.querySelector('.btn-shortcut');
        if (btn) {
            btn.onclick = (e) => {
                e.stopPropagation();
                location.href = `/maintenance?site=${encodeURIComponent(item.site)}&equip=${encodeURIComponent(item.equip)}`;
            };
        }
        listEl.appendChild(li);
    });
}

let activeUpcomingTab = 'all';

function renderUpcomingList(data) {
    const upcomingListEl = document.getElementById('dash-upcoming-list');
    const upcomingContainer = document.getElementById('dash-upcoming-container');
    const summaryEl = document.getElementById('dash-inspection-summary');
    const tabGroupEl = document.getElementById('upcoming-tab-group');

    if (!upcomingListEl || !upcomingContainer) return;
    upcomingListEl.innerHTML = '';

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const formatDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayStr = formatDateStr(today);
    const yesterdayStr = formatDateStr(yesterday);

    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const inspectionItems = [];

    let yesterdayCount = 0;
    let todayCount = 0;

    // 작업 유형별 건수 집계 객체
    const typeCounts = {
        all: { '정기': 0, '비정기': 0, '고객대응': 0, '용액제조': 0, '온라인점검': 0 },
        yesterday: { '정기': 0, '비정기': 0, '고객대응': 0, '용액제조': 0, '온라인점검': 0 },
        today: { '정기': 0, '비정기': 0, '고객대응': 0, '용액제조': 0, '온라인점검': 0 }
    };

    // 작업 유형별 우선순위 정의 (비정기 > 고객대응 > 용액제조 > 온라인점검 > 정기)
    const typePriority = {
        '비정기': 1,
        '고객대응': 2,
        '용액제조': 3,
        '온라인점검': 4,
        '정기': 5
    };

    const typeColors = {
        '정기': '#3fb950',
        '비정기': '#f85149',
        '고객대응': '#e3b341',
        '용액제조': '#a371f7',
        '온라인점검': '#58a6ff'
    };

    const inspectionMap = new Map();

    const getBaseDetailType = (item) => {
        let dt = (item.detailType || '').trim();
        if (dt) return dt;
        let c = (item.content || '').trim();
        c = c.replace(/\s*-\s*\[.*?\].*$/, '').trim();
        return c || '기타';
    };

    if (data) {
        Object.keys(data).forEach(site => {
            if (selectedSiteFilter && window.getSiteGroupName(site) !== selectedSiteFilter) return;

            if (data[site]) {
                data[site].forEach(equip => {
                    const isEtcEquip = equip.startsWith('기타(ETC)');
                    const equipName = equip.split('::')[0];
                    const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                    const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;
                    if (selectedEquipFilter && !isEtcEquip && displayName !== selectedEquipFilter) return;
                    if (selectedSerialFilter && !isEtcEquip && equip !== selectedSerialFilter) return;

                    const key = `details_${site}_${equip}`;
                    const detailData = JSON.parse(localStorage.getItem(key));

                    if (detailData) {
                        const eqStatus = (detailData.setup && detailData.setup.equipStatus) ? detailData.setup.equipStatus : '';
                        if (eqStatus === '폐기 장비') return;

                        // 1. 완료 이력 (logs) 확인 - 작업 완료된 항목만 점검 리스트에 노출
                        if (detailData.logs) {
                            detailData.logs.forEach(log => {
                                if (log.date === yesterdayStr || log.date === todayStr) {
                                    const isYest = log.date === yesterdayStr;
                                    const t = log.type || '기타';
                                    const dt = getBaseDetailType(log);
                                    // 통일된 작업 단위 그룹핑 키 (사업장::장비::날짜::작업구분::세부구분)
                                    const groupKey = `${site}::${equip}::${log.date}::${t}::${dt}`;

                                    if (inspectionMap.has(groupKey)) {
                                        const existing = inspectionMap.get(groupKey);
                                        existing.itemCount++;
                                        existing.isCompleted = true; // 완료 건
                                        if (log.id) existing.id = log.id;
                                    } else {
                                        inspectionMap.set(groupKey, {
                                            id: log.id,
                                            site: site,
                                            equip: equip,
                                            type: t,
                                            detailType: dt,
                                            content: log.content || '',
                                            date: log.date,
                                            isYesterday: isYest,
                                            isCompleted: true,
                                            priority: typePriority[t] || 99,
                                            itemCount: 1
                                        });
                                    }
                                }
                            });
                        }
                    }
                });
            }
        });
    }

    // 그룹화된 작업 건수를 inspectionItems 목록에 추가 및 통계 집계 (1 작업 = 1 건)
    inspectionMap.forEach(item => {
        if (item.isYesterday) yesterdayCount++;
        else todayCount++;

        const t = item.type;
        if (typeCounts.all[t] !== undefined) typeCounts.all[t]++;
        if (item.isYesterday) {
            if (typeCounts.yesterday[t] !== undefined) typeCounts.yesterday[t]++;
        } else {
            if (typeCounts.today[t] !== undefined) typeCounts.today[t]++;
        }

        inspectionItems.push(item);
    });

    // 우선순위 정렬 (비정기 → 고객대응 → 용액제조 → 온라인점검 → 정기 순)
    inspectionItems.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.date.localeCompare(b.date);
    });

    // 요약 건수 및 작업 구분 건수 표시 (1번째 줄: 오늘, 2번째 줄: 어제)
    if (summaryEl) {
        const makeBadgesHtml = (countsObj) => {
            return Object.keys(typeColors).map(t => {
                const cnt = countsObj[t] || 0;
                const col = typeColors[t];
                return `<span class="upcoming-summary-badge" style="display:inline-flex; align-items:center; gap:2px; font-weight:700; padding:1px 5px; border-radius:10px; background:${col}18; color:${col}; border:1px solid ${col}33;">${t} <strong style="font-weight:800;">${cnt}</strong></span>`;
            }).join('');
        };

        const todayBadges = makeBadgesHtml(typeCounts.today);
        const yesterdayBadges = makeBadgesHtml(typeCounts.yesterday);

        summaryEl.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 3px; padding: 2px 0;">
                <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                    <span class="upcoming-summary-label" style="color:var(--c-green); font-weight:700; flex-shrink:0;">오늘<span class="upcoming-count-text"> (${todayCount}건)</span>:</span>
                    <div style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center;">${todayBadges}</div>
                </div>
                <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                    <span class="upcoming-summary-label" style="color:var(--c-blue); font-weight:700; flex-shrink:0;">어제<span class="upcoming-count-text"> (${yesterdayCount}건)</span>:</span>
                    <div style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center;">${yesterdayBadges}</div>
                </div>
            </div>
        `;
    }

    // 어제 ~ 오늘 점검 리스트 전체 렌더링
    upcomingListEl.innerHTML = '';

    if (inspectionItems.length === 0) {
        upcomingListEl.innerHTML = '<div class="upcoming-empty-msg" style="padding: 16px; text-align: center; color: var(--c-text-muted); font-size: 13px;">어제 ~ 오늘 점검 내역이 없습니다.</div>';
        upcomingContainer.style.display = 'flex';
        return;
    }

    inspectionItems.forEach(item => {
        const parts = item.equip.split('::');
        const rawName = parts[0];
        const matchedModel = equipmentModels.find(m => m.name === rawName || m.abbr === rawName);
        const abbrName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : rawName;

        const detailData = JSON.parse(localStorage.getItem(`details_${item.site}_${item.equip}`)) || {};
        const custName = (detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : (parts.length > 2 ? parts[2] : '');
        const serialNo = parts.length > 1 ? parts[1] : '';

        let equipText = abbrName;
        if (custName) {
            equipText += ` (${custName})`;
        } else if (serialNo) {
            equipText += ` (${serialNo})`;
        }

        const color = typeColors[item.type] || '#8b949e';
        const dayLabel = item.isYesterday
            ? '<span style="font-size:11px; font-weight:bold; padding: 1px 5px; border-radius:3px; background:var(--c-surface-2); color:var(--c-text-muted); margin-right:4px;">어제</span>'
            : '<span style="font-size:11px; font-weight:bold; padding: 1px 5px; border-radius:3px; background:#238636; color:#ffffff; margin-right:4px;">오늘</span>';

        const div = document.createElement('div');
        div.className = 'upcoming-item';
        div.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; margin-bottom: 6px; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: 6px; cursor: pointer; transition: background 0.2s;';

        div.onmouseenter = () => div.style.background = 'var(--c-surface-2)';
        div.onmouseleave = () => div.style.background = 'var(--c-surface)';

        div.onclick = () => {
            if (typeof window.openEventDetailModal === 'function') {
                window.openEventDetailModal(item.site, item.equip, item.id, item.isCompleted, { hideActionBtns: true });
            } else if (typeof openEventDetailModal === 'function') {
                openEventDetailModal(item.site, item.equip, item.id, item.isCompleted, { hideActionBtns: true });
            }
        };

        const detailDisplayText = (item.detailType && item.detailType.trim())
            ? item.detailType.trim()
            : item.content;

        div.innerHTML = `
                <div style="display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1;">
                    <div class="upcoming-item-title" style="display: flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600; color: var(--c-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                        ${dayLabel}
                        <span style="color: var(--c-text-muted);">[${escapeHtml(item.site)}]</span>
                        <span style="color: var(--c-text);">${escapeHtml(equipText)}</span>
                    </div>
                    <div style="font-size: 12px; color: var(--c-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                        ${escapeHtml(detailDisplayText)}
                    </div>
                </div>
                <div style="margin-left: 8px; flex-shrink: 0;">
                    <span style="font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 12px; background: ${color}22; color: ${color}; border: 1px solid ${color}44;">
                        ${item.type}
                    </span>
                </div>
            `;

        upcomingListEl.appendChild(div);
    });

    upcomingContainer.style.display = 'flex';
}

/* ==========================================================================
   6. 셋업 현황 대시보드 (Setup Dashboard)
   ========================================================================== */
function updateSetupDashboard() {
    localStorage.setItem('setupDashboardFilter', JSON.stringify(setupDashboardFilter));
    localStorage.setItem('currentGanttFilters', JSON.stringify(currentGanttFilters));

    const data = getDashboardData();
    let activeSetupEquips = [];
    let completedSetupEquips = []; // [추가] 완료된 셋업
    let siteStats = {};
    let equipCounts = {};

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    Object.keys(data).forEach(site => {
        let groupName = typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : '기타사업장';
        if (data[site] && Array.isArray(data[site])) {
            data[site].forEach(equip => {
                if (equip.startsWith('기타(ETC)')) return;

                // [추가] ADMIN 장비 구분에서 '셋업 장비'로 구분된 장비만 HOME 셋업관리에 반영
                const detailKey = `details_${site}_${equip}`;
                const equipDetailData = JSON.parse(localStorage.getItem(detailKey)) || {};
                const equipStatus = (equipDetailData.setup && equipDetailData.setup.equipStatus) ? equipDetailData.setup.equipStatus : '';
                if (equipStatus !== '셋업 장비' && !equipStatus.includes('셋업')) return;

                const detailData = setupData[`${site}::${equip}`];
                const completeItem = (detailData && detailData.setupDetails) ? detailData.setupDetails.find(d => d.content === '셋업 완료') : null;
                const isCompleted = completeItem && completeItem.completed;

                if (!isCompleted) {
                    activeSetupEquips.push({ site, equip, isCompleted: false });
                    siteStats[groupName] = (siteStats[groupName] || 0) + 1;
                    const equipName = equip.split('::')[0];
                    const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                    const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;
                    equipCounts[displayName] = (equipCounts[displayName] || 0) + 1;
                } else if (isCompleted) {
                    // [추가] 완료일 기준 1달(한 달) 이내인지 확인
                    let isWithinOneMonth = true;
                    if (completeItem.date) {
                        const [y, m, d] = completeItem.date.split('-').map(Number);
                        const compDate = new Date(y, m - 1, d);
                        const oneMonthAgo = new Date();
                        oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
                        oneMonthAgo.setHours(0, 0, 0, 0);

                        if (compDate < oneMonthAgo) {
                            isWithinOneMonth = false;
                        }
                    }

                    // [수정] 완료 처리(워런티 등)가 안 된 장비이거나, 완료 처리되었더라도 1달이 지나지 않은 장비 표시
                    if (equipStatus !== '워런티' && equipStatus !== '가동 장비' && equipStatus !== '유휴 장비' || isWithinOneMonth) {
                        completedSetupEquips.push({ site, equip, date: completeItem.date, rejectReason: completeItem.rejectReason, equipStatus: equipStatus });

                        // [추가] 셋업 완료된 장비도 '장비 정보' 리스트에 계속 표시되도록 활성 리스트에 포함
                        activeSetupEquips.push({ site, equip, isCompleted: true });

                        // [추가] 승인 대기 중인 장비도 사업장 및 장비 현황 차트에 포함시켜 수치 오차 방지
                        siteStats[groupName] = (siteStats[groupName] || 0) + 1;
                        const equipName = equip.split('::')[0];
                        const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                        const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;
                        equipCounts[displayName] = (equipCounts[displayName] || 0) + 1;
                    }
                }
            });
        }
    });

    const allSetupEquips = activeSetupEquips; // [수정] activeSetupEquips에 완료된 항목도 포함되었으므로 통합 배열로 사용
    const totalActive = allSetupEquips.length;
    const siteStatsArr = Object.keys(siteStats).map(key => ({ name: key, count: siteStats[key] }));
    const equipStatsArr = Object.keys(equipCounts).map(key => ({ name: key, count: equipCounts[key] }));

    renderSetupCompletedList(completedSetupEquips); // [수정] 셋업 완료 장비 리스트 렌더링
    renderSetupSiteStatus(siteStatsArr, totalActive, allSetupEquips);
    renderSetupEquipChart(equipStatsArr, totalActive, allSetupEquips);
    renderSetupEquipDetailList(activeSetupEquips);
    renderSetupIdleList(activeSetupEquips); // [변경] 예정 작업 → 셋업 진행 이슈
    if (typeof renderGanttChart === 'function') renderGanttChart();
}

function renderSetupCompletedList(completedEquips) {
    const listEl = document.getElementById('setup-completed-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (completedEquips.length === 0) {
        listEl.innerHTML = `<li class="list-empty-msg">완료된 셋업 장비 없음</li>`;
        return;
    }

    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    // Sort by completion date, newest first
    completedEquips.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    completedEquips.forEach(item => {
        const info = formatEquipDisplayInfo(item.site, item.equip, equipmentModels);

        let displayStatus = '셋업 완료';
        if (item.equipStatus === '이관 대기') displayStatus = '이관 대기';
        else if (['워런티', '가동 장비', '유휴 장비'].includes(item.equipStatus)) displayStatus = '이관 완료';

        let statusColor = '#1f6feb'; // 파랑 (셋업 완료)
        if (displayStatus === '이관 대기') statusColor = '#d29922'; // 주황
        else if (displayStatus === '이관 완료') statusColor = '#3fb950'; // 초록

        const li = document.createElement('li');
        li.className = 'status-list-item';

        if (item.rejectReason) {
            li.style.borderLeft = '4px solid #da3633';
            li.innerHTML = `
                <div style="flex: 1; display: flex; flex-direction: column; min-width: 0; padding-left: 5px;">
                    <div style="display: flex; align-items: center;">
                        <span class="status-name" title="${info.fullTitle}" style="margin-right: 0;">${info.mainInfo}${info.subInfo ? `<span class="equip-serial">${info.subInfo}</span>` : ''}</span>
                    </div>
                    <div style="font-size: 11px; color: #da3633; margin-top: 2px;">반려 사유: ${escapeHtml(item.rejectReason)}</div>
                </div>
                <span style="width: 70px; text-align: center; font-size: 12px; color: ${statusColor}; font-weight: bold; flex-shrink: 0;">${displayStatus}</span>
                <span class="status-count" style="width: 80px; text-align: center; font-size: 12px; color: var(--c-text-muted); flex-shrink: 0;">${item.date || '-'}</span>
            `;
        } else {
            li.innerHTML = `
                <div style="flex: 1; display: flex; align-items: center; min-width: 0;">
                    <span class="status-name" title="${info.fullTitle}">${info.mainInfo}${info.subInfo ? `<span class="equip-serial">${info.subInfo}</span>` : ''}</span>
                </div>
                <span style="width: 70px; text-align: center; font-size: 12px; color: ${statusColor}; font-weight: bold; flex-shrink: 0;">${displayStatus}</span>
                <span class="status-count" style="width: 80px; text-align: center; font-size: 12px; color: var(--c-text-muted); flex-shrink: 0;">${item.date || '-'}</span>
            `;
        }

        li.onclick = () => window.openSetupCompleteModal(item.site, item.equip);
        listEl.appendChild(li);
    });
}

function renderSetupSiteStatus(siteStats, totalEquip, activeEquips) {
    const listEl = document.getElementById('setup-site-status-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (totalEquip === 0) {
        listEl.innerHTML = `<li class="list-empty-msg">진행 중인 셋업 없음</li>`;
        return;
    }

    const sortedStats = [...siteStats].sort((a, b) => b.count - a.count);

    const allLi = document.createElement('li');
    allLi.className = 'status-list-item';
    if (!setupDashboardFilter.site) allLi.classList.add('active');
    allLi.innerHTML = `<span class="status-color status-color-all"></span><span class="status-name">전체</span><span class="status-count">${totalEquip}</span>`;
    allLi.onclick = () => {
        setupDashboardFilter.site = '';
        setupDashboardFilter.equip = '';
        currentGanttFilters = { site: '', equip: '' };
        currentSearchFilters = { site: '', equip: '' };
        renderCalendar();
        updateSetupDashboard();
    };
    listEl.appendChild(allLi);

    sortedStats.forEach((stat) => {
        const color = window.getSiteColor(stat.name);
        const li = document.createElement('li');
        li.className = 'status-list-item';
        if (setupDashboardFilter.site === stat.name) li.classList.add('active');
        li.innerHTML = `<span class="status-color" style="background-color: ${color};"></span><span class="status-name" title="${escapeHtml(stat.name)}">${escapeHtml(stat.name)}</span><span class="status-count">${stat.count}</span>`;
        li.onclick = () => {
            setupDashboardFilter.site = (setupDashboardFilter.site === stat.name) ? '' : stat.name;
            setupDashboardFilter.equip = '';
            currentGanttFilters = { site: '', equip: '' };
            updateSetupDashboard();
        };
        listEl.appendChild(li);
    });
}

function renderSetupEquipChart(equipStats, totalEquip, activeEquips) {
    let filteredEquips = activeEquips;
    if (setupDashboardFilter.site) {
        filteredEquips = activeEquips.filter(e => window.getSiteGroupName(e.site) === setupDashboardFilter.site);
    }

    // [변경] 같은 프로젝트 번호의 장비는 1개로 셈 (프로젝트 번호가 없는 장비는 장비마다 1개)
    const projectKeyOf = (e) => {
        const detail = JSON.parse(localStorage.getItem(`details_${e.site}_${e.equip}`)) || {};
        const projectNo = String((detail.setup && detail.setup.projectNo) || '').trim().toUpperCase();
        return projectNo ? `P:${projectNo}` : `E:${e.site}::${e.equip}`;
    };
    let filteredStats = {};   // 장비명 → 프로젝트 키 Set
    const allProjects = new Set();
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    filteredEquips.forEach(e => {
        const name = e.equip.split('::')[0];
        const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
        const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
        const key = projectKeyOf(e);
        (filteredStats[displayName] = filteredStats[displayName] || new Set()).add(key);
        allProjects.add(key);
    });

    const statsArr = Object.keys(filteredStats).map(key => ({ name: key, count: filteredStats[key].size }));
    const filteredTotal = allProjects.size;

    const listEl = document.getElementById('setup-equip-status-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (filteredTotal === 0) {
        listEl.innerHTML = `<li class="list-empty-msg">데이터 없음</li>`;
        return;
    }

    const colors = ['#a371f7', '#f0883e', '#3fb950', '#da3633', '#8957e5', '#d29922', '#238636', '#1f6feb'];
    const sortedStats = [...statsArr].sort((a, b) => b.count - a.count);

    const allLi = document.createElement('li');
    allLi.className = 'status-list-item';
    if (!setupDashboardFilter.equip) allLi.classList.add('active');
    allLi.innerHTML = `<span class="status-color status-color-all"></span><span class="status-name">전체</span><span class="status-count">${filteredTotal}</span>`;
    allLi.onclick = () => {
        setupDashboardFilter.equip = '';
        currentGanttFilters = { site: '', equip: '' };
        currentSearchFilters.equip = '';
        renderCalendar();
        updateSetupDashboard();
    };
    listEl.appendChild(allLi);

    sortedStats.forEach((stat, index) => {
        const color = colors[index % colors.length];
        const li = document.createElement('li');
        li.className = 'status-list-item';
        if (setupDashboardFilter.equip === stat.name) li.classList.add('active');
        li.innerHTML = `<span class="status-color" style="background-color: ${color};"></span><span class="status-name" title="${escapeHtml(stat.name)}">${escapeHtml(stat.name)}</span><span class="status-count">${stat.count}</span>`;
        li.onclick = () => {
            setupDashboardFilter.equip = (setupDashboardFilter.equip === stat.name) ? '' : stat.name;
            currentGanttFilters = { site: '', equip: '' };
            updateSetupDashboard();
        };
        listEl.appendChild(li);
    });
}

function renderSetupEquipDetailList(activeEquips) {
    const listEl = document.getElementById('setup-equip-detail-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    let filtered = activeEquips;
    if (setupDashboardFilter.site) filtered = filtered.filter(e => window.getSiteGroupName(e.site) === setupDashboardFilter.site);
    if (setupDashboardFilter.equip) {
        filtered = filtered.filter(e => {
            const name = e.equip.split('::')[0];
            const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
            const displayName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
            return displayName === setupDashboardFilter.equip;
        });
    }

    // [추가] 검색어 필터링 적용 (사업장, 모델명, 시리얼, 고객사 장비명, 프로젝트 번호)
    if (setupEquipDetailSearchKeyword) {
        const kws = setupEquipDetailSearchKeyword.split(/\s+/);
        filtered = filtered.filter(item => {
            const info = formatEquipDisplayInfo(item.site, item.equip, equipmentModels);
            const detailData = JSON.parse(localStorage.getItem(`details_${item.site}_${item.equip}`)) || {};
            const projectNo = (detailData.setup && detailData.setup.projectNo) ? detailData.setup.projectNo : '';
            const searchStr = `${info.mainInfo} ${info.subInfo} ${item.equip} ${projectNo}`.toLowerCase();
            return kws.every(kw => searchStr.includes(kw));
        });
    }

    if (filtered.length === 0) {
        listEl.innerHTML = '<li class="list-empty-msg">데이터 없음</li>';
        return;
    }

    // [변경] 같은 프로젝트 번호의 장비는 한 줄로 묶어 '프로젝트 번호 + 장비 모델 몇 대' 로 표시
    //        (프로젝트 번호가 없는 장비는 기존처럼 장비 한 대씩 표시)
    const groups = [];
    const groupByKey = {};
    filtered.forEach(item => {
        const projectNo = (typeof window.getSetupProjectNo === 'function') ? window.getSetupProjectNo(item.site, item.equip) : '';
        const key = projectNo ? `${item.site}::${projectNo}` : `${item.site}::${item.equip}`;
        if (!groupByKey[key]) {
            groupByKey[key] = { site: item.site, projectNo, items: [] };
            groups.push(groupByKey[key]);
        }
        groupByKey[key].items.push(item);
    });

    groups.forEach(group => {
        // 대표 장비 (프로젝트 장비 목록의 첫 장비 = 셋업 일지 저장 기준)
        const projectEquips = (group.projectNo && typeof window.getSetupProjectEquips === 'function')
            ? window.getSetupProjectEquips(group.site, group.items[0].equip) : [];
        const repEquip = projectEquips.find(e => group.items.some(it => it.equip === e)) || group.items[0].equip;
        const item = { site: group.site, equip: repEquip };
        const groupEquips = group.items.map(it => it.equip);

        let nameHtml, titleText;
        if (group.projectNo) {
            const modelCounts = {};
            group.items.forEach(it => {
                const name = formatEquipDisplayInfo(it.site, it.equip, equipmentModels).name;
                modelCounts[name] = (modelCounts[name] || 0) + 1;
            });
            const modelText = Object.keys(modelCounts).map(n => `${n} ${modelCounts[n]}대`).join(', ');
            // 1줄: 사업장 > 프로젝트 번호 / 2줄: 장비 모델·수량
            nameHtml = `<span style="display:block; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(group.site)} > ${escapeHtml(group.projectNo)}</span>`
                + `<span style="display:block; overflow:hidden; text-overflow:ellipsis; color:var(--c-text-muted); font-size:12px; font-weight:normal; margin-top:2px;">${escapeHtml(modelText)}</span>`;
            titleText = `${group.site} > ${group.projectNo} [${modelText}]`;
        } else {
            // [변경] 프로젝트 번호 없는 장비: 1줄 '프로젝트 번호 미작성' / 2줄 모델 [고객사 장비명 또는 시리얼]
            const info = formatEquipDisplayInfo(item.site, item.equip, equipmentModels);
            const plainSub = info.subInfo.replace(/<[^>]*>?/gm, '');
            nameHtml = `<span style="display:block; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(group.site)} > <span style="color:var(--c-text-muted);">프로젝트 번호 미작성</span></span>`
                + `<span style="display:block; overflow:hidden; text-overflow:ellipsis; color:var(--c-text-muted); font-size:12px; font-weight:normal; margin-top:2px;">${escapeHtml(info.name)}${info.subInfo ? ` ${info.subInfo}` : ''}</span>`;
            titleText = `${group.site} > 프로젝트 번호 미작성 (${info.name}${plainSub ? ` ${plainSub}` : ''})`;
        }

        const li = document.createElement('li');
        li.className = 'status-list-item';

        const isActive = currentGanttFilters.site === item.site && groupEquips.includes(currentGanttFilters.equip);
        if (isActive) {
            li.classList.add('active');
        }

        const allCompleted = group.items.every(it => it.isCompleted);
        const progressColor = allCompleted ? '#3fb950' : '#1f6feb'; // 완료: 녹색, 진행중: 파란색

        li.innerHTML = `
            <span class="status-color equip-bar" style="background-color: ${progressColor};"></span>
            <div style="flex: 1; display: flex; align-items: center; min-width: 0;">
                <span class="status-name" title="${escapeHtml(titleText)}" style="margin-right: 0;">${nameHtml}</span>
            </div>
            <button class="btn-shortcut" style="margin-left: 10px;">이동</button>
        `;
        li.onclick = () => {
            if (isActive) {
                currentGanttFilters.site = '';
                currentGanttFilters.equip = '';
            } else {
                currentGanttFilters.site = item.site;
                currentGanttFilters.equip = item.equip;

                setTimeout(() => {
                    const ganttWrapper = document.getElementById('gantt-wrapper');
                    if (ganttWrapper) {
                        ganttWrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                }, 100);
            }
            updateSetupDashboard();
        };

        const btn = li.querySelector('.btn-shortcut');
        if (btn) {
            btn.onclick = (e) => {
                e.stopPropagation();
                location.href = `/setup?site=${encodeURIComponent(item.site)}&equip=${encodeURIComponent(item.equip)}`;
            };
        }
        listEl.appendChild(li);
    });
}

// [추가] 셋업 진행 이슈: 셋업 단계(사전 작업 제외)를 하나라도 시작한 미완료 프로젝트를
//        최근 작업일(셋업 일지 기준)부터 며칠 지났는지 오래된 순으로 표시
function renderSetupIdleList(activeEquips) {
    const listEl = document.getElementById('setup-idle-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    const countEl = document.getElementById('setup-idle-count');
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let filtered = activeEquips.filter(e => !e.isCompleted);
    if (setupDashboardFilter.site) filtered = filtered.filter(e => window.getSiteGroupName(e.site) === setupDashboardFilter.site);
    if (setupDashboardFilter.equip) {
        filtered = filtered.filter(e => {
            const name = e.equip.split('::')[0];
            const matchedModel = equipmentModels.find(m => m.name === name || m.abbr === name);
            return ((matchedModel && matchedModel.abbr) ? matchedModel.abbr : name) === setupDashboardFilter.equip;
        });
    }

    // 같은 프로젝트 번호의 장비는 한 줄로 묶음
    const groups = [];
    const groupByKey = {};
    filtered.forEach(item => {
        const projectNo = (typeof window.getSetupProjectNo === 'function') ? window.getSetupProjectNo(item.site, item.equip) : '';
        const key = projectNo ? `${item.site}::${projectNo}` : `${item.site}::${item.equip}`;
        if (!groupByKey[key]) {
            groupByKey[key] = { site: item.site, projectNo, items: [] };
            groups.push(groupByKey[key]);
        }
        groupByKey[key].items.push(item);
    });

    const rows = [];
    groups.forEach(group => {
        const projectEquips = (group.projectNo && typeof window.getSetupProjectEquips === 'function')
            ? window.getSetupProjectEquips(group.site, group.items[0].equip) : [];
        const repEquip = projectEquips.find(e => group.items.some(it => it.equip === e)) || group.items[0].equip;
        let stages, overall;
        try {
            const equipData = window.getSetupProjectData(group.site, repEquip, setupData);
            ({ stages, overall } = window.computeSetupProgress(equipData, window.getSetupTemplateRawForEquip(group.site, repEquip)));
            group.logs = equipData.setupLogs || [];
        } catch (e) { return; }

        const progStages = stages.filter(st => !st.noProgress && !st.excluded);
        const started = progStages.some(st => st.subs.some(s => s.status === '완료' || s.status === '진행 중'));
        if (!started) return;

        const lastDate = group.logs.map(l => String(l.date || '').substring(0, 10))
            .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop() || '';
        let days = null;
        if (lastDate) {
            const [y, m, d] = lastDate.split('-').map(Number);
            days = Math.round((today - new Date(y, m - 1, d)) / 86400000);
        }
        const curStage = progStages.find(st => st.percent < 100);
        rows.push({ group, repEquip, lastDate, days, overall, curStage });
    });

    // 오래 쉰 프로젝트가 위로 (작업일이 없는 프로젝트는 맨 아래)
    rows.sort((a, b) => (b.days === null ? -1 : b.days) - (a.days === null ? -1 : a.days));
    if (countEl) countEl.textContent = `(${rows.length})`;

    if (rows.length === 0) {
        listEl.innerHTML = '<li class="list-empty-msg">셋업을 진행 중인 프로젝트가 없습니다.</li>';
        return;
    }

    rows.forEach(row => {
        const { group, repEquip } = row;
        let mainText;
        if (group.projectNo) {
            const modelCounts = {};
            group.items.forEach(it => {
                const name = formatEquipDisplayInfo(it.site, it.equip, equipmentModels).name;
                modelCounts[name] = (modelCounts[name] || 0) + 1;
            });
            mainText = `${group.site} > ${group.projectNo} [${Object.keys(modelCounts).map(n => `${n} ${modelCounts[n]}대`).join(', ')}]`;
        } else {
            const info = formatEquipDisplayInfo(group.site, repEquip, equipmentModels);
            const plainSub = info.subInfo.replace(/<[^>]*>?/gm, '');
            mainText = `${group.site} > ${info.name}${plainSub ? ` ${plainSub}` : ''}`;
        }

        // 경과일 색: 3일 이내 초록 / 7일 이내 주황 / 그 이상 빨강
        const color = row.days === null ? '#8b949e' : row.days <= 3 ? '#3fb950' : row.days <= 7 ? '#d29922' : '#f85149';
        const dayText = row.days === null ? '-' : (row.days <= 0 ? '오늘' : `D+${row.days}`);
        // 현재 단계는 '1단계 - 납품/정위치' → '1단계' 로 줄여 표시 (전체 이름은 툴팁)
        const stageText = row.curStage ? `${row.curStage.category.split(' - ')[0]} ${Math.round(row.curStage.percent)}%` : '마무리 대기';
        const metaText = `최근 작업 ${row.lastDate || '-'} · ${stageText} · 전체 ${Math.round(row.overall)}%`;
        const metaTitle = row.curStage ? `${metaText} (${row.curStage.category})` : metaText;

        const li = document.createElement('li');
        li.className = 'upcoming-item';
        li.style.borderLeft = `4px solid ${color}`;
        li.innerHTML = `
            <div style="font-size: 12px; font-weight: 800; color: ${color}; min-width: 46px; flex-shrink: 0;">${dayText}</div>
            <div style="display: flex; flex-direction: column; gap: 4px; overflow: hidden; flex: 1; min-width: 0;">
                <span style="font-size: 13px; font-weight: bold; color: var(--c-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(mainText)}">${escapeHtml(mainText)}</span>
                <span style="font-size: 11px; color: var(--c-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(metaTitle)}">${escapeHtml(metaText)}</span>
            </div>
        `;
        // 클릭: 아래 셋업 진행률에서 해당 프로젝트 보기
        li.onclick = () => {
            currentGanttFilters.site = group.site;
            currentGanttFilters.equip = repEquip;
            updateSetupDashboard();
            setTimeout(() => {
                const ganttWrapper = document.getElementById('gantt-wrapper');
                if (ganttWrapper) ganttWrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 100);
        };
        listEl.appendChild(li);
    });
}

/* ==========================================================================
   7. 장기 Down 설비 (Tracking 진행중 전체)
   ========================================================================== */
// 장기 Down 설비 사업장(그룹) 필터 ('' = 전체), 초기값은 계정 사업장
var homeIssueSiteFilter = '';
var homeIssueSiteFilterInit = false;

function getHomeIssueAccountSite() {
    const deptSite = window.getSiteByDepartment ? window.getSiteByDepartment(sessionStorage.getItem('userDepartment')) : '';
    if (deptSite) return deptSite;
    const raw = sessionStorage.getItem('user_site') || sessionStorage.getItem('userSite') || (window.currentUser && window.currentUser.site) || '';
    if (!raw || ['전체', '구분없음', 'None', 'null'].includes(raw)) return '';
    return window.getSiteGroupName ? window.getSiteGroupName(raw) : raw;
}

function getHomeIssueSiteGroup(site) {
    return typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : site;
}

function restructureHomeMaintenance() {
    const allLeftCharts = document.querySelectorAll('.maint-left-charts');
    let maintLeftCharts = null;

    for (let el of allLeftCharts) {
        const parent = el.closest('div[id*="maint"], div[id*="Maint"], .dashboard-col, .home-dashboard');
        if (parent) {
            if (parent.id && parent.id.toLowerCase().includes('maint')) {
                maintLeftCharts = el;
                break;
            }
            const titleEl = parent.querySelector('.section-title');
            if (titleEl && titleEl.textContent.includes('운영')) {
                maintLeftCharts = el;
                break;
            }
        }
    }

    if (!maintLeftCharts && allLeftCharts.length > 1) {
        maintLeftCharts = allLeftCharts[1];
    } else if (!maintLeftCharts && allLeftCharts.length === 1) {
        maintLeftCharts = allLeftCharts[0];
    }

    if (!maintLeftCharts) return;

    loadHomeTroubleShares(); // [추가] Trouble 이슈 공유 카드

    if (maintLeftCharts.querySelector('#home-issue-card')) {
        populateEquipmentIssues();
        return;
    }

    const existingCard = document.getElementById('home-issue-card');
    if (existingCard && !maintLeftCharts.contains(existingCard)) {
        existingCard.remove();
    }

    const issueCard = document.createElement('div');
    issueCard.id = 'home-issue-card';
    issueCard.className = 'status-group card-like';
    issueCard.innerHTML = `
        <div style="position: relative; display: flex; justify-content: center; align-items: center; min-height: 26px; width: 100%; align-self: stretch; box-sizing: border-box;">
            <h3 class="status-group-title" style="color: #eb371f; margin: 0; width: 100%; text-align: center; padding: 0 90px; box-sizing: border-box;" title="Tracking 진행중(정상화 미완료) 전체 작업">장기 Down 설비 <span id="home-issue-count" style="font-size: 12px; color: var(--c-text-muted);"></span></h3>
            <a href="/tracking" class="btn-move" style="position: absolute; right: 0; top: 50%; transform: translateY(-50%); font-size: 11px; padding: 2px 8px; text-decoration: none;">Tracking 이동</a>
        </div>
        <div id="home-issue-filters" style="margin: -9px 0; display: flex; align-items: center; gap: 6px; width: 100%; align-self: stretch; box-sizing: border-box;">
            <select id="home-issue-sort" title="장기 Down 설비 정렬" style="font-size: 13px; padding: 4px 8px; min-height: 28px; border: 1px solid var(--c-border, #ccc); border-radius: 4px; background: var(--c-bg, #fff); color: var(--c-text); cursor: pointer;">
                <option value="down">장기 Down</option>
                <option value="due">조치 예정일</option>
            </select>
            <select id="home-issue-site" title="사업장 필터" style="font-size: 13px; padding: 4px 8px; min-height: 28px; max-width: 50%; border: 1px solid var(--c-border, #ccc); border-radius: 4px; background: var(--c-bg, #fff); color: var(--c-text); cursor: pointer;">
                <option value="">전체 사업장</option>
            </select>
        </div>
        <div class="status-list-container" style="flex: 1; min-height: 0; width: 100%; border: none; overflow: hidden; display: flex; flex-direction: column;">
            <ul id="home-issue-list" class="upcoming-list" style="padding: 0; margin: 0; list-style: none; flex: 1; min-height: 0; overflow-y: auto;"></ul>
        </div>
    `;

    maintLeftCharts.insertBefore(issueCard, maintLeftCharts.firstChild);
    const sortSel = issueCard.querySelector('#home-issue-sort');
    sortSel.value = localStorage.getItem('home_issue_sort') === 'due' ? 'due' : 'down';
    sortSel.addEventListener('change', () => {
        localStorage.setItem('home_issue_sort', sortSel.value);
        populateEquipmentIssues();
    });
    const siteSel = issueCard.querySelector('#home-issue-site');
    siteSel.addEventListener('change', () => {
        homeIssueSiteFilter = siteSel.value;
        populateEquipmentIssues();
    });
    populateEquipmentIssues();
}
window.restructureHomeMaintenance = restructureHomeMaintenance; // UI 렌더링 후 호출용 유지

/* ==========================================================================
   [추가] Trouble 이슈 공유 (Trouble 상세 정보에서 '이슈 내부 공유'한 이력)
   ========================================================================== */
let homeTroubleShareLoading = false;

async function loadHomeTroubleShares() {
    const listEl = document.getElementById('home-trouble-share-list');
    if (!listEl || homeTroubleShareLoading) return;
    if (sessionStorage.getItem('isLoggedIn') !== 'true') return;
    homeTroubleShareLoading = true;
    try {
        const res = await fetch('/api/trouble/shared', { headers: { 'X-CSRFToken': getCookie('csrf_token') } });
        const json = await res.json();
        renderHomeTroubleShares(json.status === 'success' ? (json.data || []) : []);
    } catch (e) {
        console.error('Trouble share load error:', e);
        listEl.innerHTML = '<li class="list-empty-msg">Trouble 이슈 공유 목록을 불러오지 못했습니다.</li>';
    } finally {
        homeTroubleShareLoading = false;
    }
}
window.loadHomeTroubleShares = loadHomeTroubleShares;

// 조치 상태 필터 ('' = 전체, 'doing' = 조치중, 'done' = 완료), 사업장(그룹) 필터 ('' = 전체, 초기값은 전체 사업장)
let homeTroubleShareItems = [];
let homeTroubleShareStatusFilter = ['doing', 'done'].includes(localStorage.getItem('home_trouble_share_status')) ? localStorage.getItem('home_trouble_share_status') : '';
let homeTroubleShareSiteFilter = '';
let homeTroubleShareFilterBound = false;

function isHomeTroubleShareDone(t) {
    return t.status === '조치완료' || t.status === '기록완료';
}

function bindHomeTroubleShareFilters() {
    if (homeTroubleShareFilterBound) return;
    const statusSel = document.getElementById('home-trouble-share-status');
    const siteSel = document.getElementById('home-trouble-share-site');
    if (!statusSel || !siteSel) return;
    homeTroubleShareFilterBound = true;
    statusSel.addEventListener('change', () => {
        homeTroubleShareStatusFilter = statusSel.value;
        localStorage.setItem('home_trouble_share_status', statusSel.value);
        renderHomeTroubleShares(homeTroubleShareItems);
    });
    siteSel.addEventListener('change', () => {
        homeTroubleShareSiteFilter = siteSel.value;
        renderHomeTroubleShares(homeTroubleShareItems);
    });
}

function renderHomeTroubleShares(allItems) {
    const listEl = document.getElementById('home-trouble-share-list');
    if (!listEl) return;
    homeTroubleShareItems = allItems || [];
    bindHomeTroubleShareFilters();

    // 사업장(그룹) 필터 옵션 갱신 (공유 목록에 있는 사업장 + 계정 사업장)
    const accountSite = getHomeIssueAccountSite();
    const siteSet = new Set(homeTroubleShareItems.map(t => getHomeIssueSiteGroup(t.site)).filter(Boolean));
    if (accountSite) siteSet.add(accountSite);
    const sites = [...siteSet].sort((a, b) => String(a).localeCompare(String(b), 'ko'));
    if (homeTroubleShareSiteFilter && !sites.includes(homeTroubleShareSiteFilter)) homeTroubleShareSiteFilter = '';
    const siteSel = document.getElementById('home-trouble-share-site');
    if (siteSel) {
        siteSel.innerHTML = '<option value="">전체 사업장</option>' +
            sites.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
        siteSel.value = homeTroubleShareSiteFilter;
    }
    const statusSel = document.getElementById('home-trouble-share-status');
    if (statusSel) statusSel.value = homeTroubleShareStatusFilter;

    const items = homeTroubleShareItems.filter(t => {
        if (homeTroubleShareSiteFilter && getHomeIssueSiteGroup(t.site) !== homeTroubleShareSiteFilter) return false;
        if (homeTroubleShareStatusFilter === 'done' && !isHomeTroubleShareDone(t)) return false;
        if (homeTroubleShareStatusFilter === 'doing' && isHomeTroubleShareDone(t)) return false;
        return true;
    });
    const filtered = !!(homeTroubleShareSiteFilter || homeTroubleShareStatusFilter);

    const countEl = document.getElementById('home-trouble-share-count');
    if (countEl) countEl.textContent = filtered ? `(${items.length}/${homeTroubleShareItems.length})` : `(${items.length})`;

    if (!homeTroubleShareItems.length) {
        listEl.innerHTML = "<li class=\"list-empty-msg\"><span>공유된 Trouble 이슈가 없습니다.</span><span class=\"home-trouble-share-empty-sub\">Trouble 상세 정보의 [📢 이슈 내부 공유]로 공유할 수 있습니다.</span></li>";
        return;
    }
    if (!items.length) {
        listEl.innerHTML = '<li class="list-empty-msg"><span>선택한 조건의 공유 이슈가 없습니다.</span></li>';
        return;
    }

    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    listEl.innerHTML = '';
    items.forEach(t => {
        const matched = equipmentModels.find(m => m.name === t.model || m.abbr === t.model);
        const modelName = (matched && matched.abbr) ? matched.abbr : (t.model || '-');
        const sub = t.cust_equip_name ? `[${t.cust_equip_name}]` : (t.serial ? `(${t.serial})` : '');
        const done = isHomeTroubleShareDone(t);
        const color = done ? 'var(--c-green)' : 'var(--c-orange)';
        const dateVal = String(t.occur_date || t.action_date || '').slice(0, 10) || '-';
        // [수정] 이슈 내용(트러블 상황)만 표시, 비어 있으면 'ISSUE 증상 미입력'
        const issueRaw = String(t.situation || '').split('\n').map(s => s.trim()).filter(Boolean).join(' ');
        const issue = issueRaw || 'ISSUE 증상 미입력';
        const sharedText = t.shared_by ? `공유 ${t.shared_by}${t.shared_at ? ` · ${t.shared_at}` : ''}` : '';

        const li = document.createElement('li');
        li.className = 'upcoming-item home-trouble-share-item';
        li.style.borderLeft = `4px solid ${color}`;
        li.title = `${t.site || ''} ${modelName} ${sub}\n발생 ${dateVal} · ${done ? '조치완료' : '조치중'}\n${issue}${sharedText ? `\n${sharedText}` : ''}`;
        li.innerHTML = `
            <div class="home-trouble-share-state" style="color: ${color};">${done ? '완료' : '조치중'}</div>
            <div class="home-trouble-share-main">
                <span class="home-trouble-share-equip">${escapeHtml(t.site || '-')} · ${escapeHtml(modelName)} <span class="equip-serial">${escapeHtml(sub)}</span></span>
                <span class="home-trouble-share-issue${issueRaw ? '' : ' is-empty'}">${escapeHtml(issue)}</span>
                <span class="home-trouble-share-meta">발생 ${escapeHtml(dateVal)}${sharedText ? ` · ${escapeHtml(sharedText)}` : ''}</span>
            </div>`;
        // [수정] Trouble 메뉴로 이동하지 않고 Home에서 Trouble 상세 정보 창만 열기
        li.onclick = () => {
            if (typeof window.openTroubleDetailById === 'function') window.openTroubleDetailById(t.id, t.source || 'trouble');
            else window.location.href = `/trouble?open=${encodeURIComponent(t.id)}`;
        };
        listEl.appendChild(li);
    });
}

// [Tracking] 레포트(조치 예정일) 캐시 - 로그인 시 1회 로드
let homeTrackingReports = null;   // Map(`${equipId}|${familyId}` -> report), 미로드 시 null
let homeTrackingReportsLoading = false;

async function loadHomeTrackingReports() {
    if (homeTrackingReportsLoading || homeTrackingReports) return;
    if (sessionStorage.getItem('isLoggedIn') !== 'true') return;
    homeTrackingReportsLoading = true;
    try {
        const res = await fetch('/api/tracking/reports', { headers: { 'X-CSRFToken': getCookie('csrf_token') } });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status !== 'success') return;
        homeTrackingReports = new Map((data.reports || []).map(r => [`${r.equipId}|${r.familyId}`, r]));
        populateEquipmentIssues();
    } catch (e) {
        console.error('Failed to load tracking reports (home):', e);
    } finally {
        homeTrackingReportsLoading = false;
    }
}

function getHomeTrackingDueDate(site, equipKey, familyId) {
    if (!homeTrackingReports) return null;
    const equipId = typeof window.getEquipmentDbId === 'function' ? window.getEquipmentDbId(site, equipKey) : `${site}::${equipKey}`;
    const report = homeTrackingReports.get(`${equipId}|${familyId}`);
    return (report && report.dueDate) || '';
}

// 조치 예정일 경과일 (오늘 기준, 지나지 않았으면 0 이하)
function getDueOverDays(dueDate) {
    const m = String(dueDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return 0;
    const due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((today - due) / 86400000);
}

function populateEquipmentIssues() {
    const issueList = document.getElementById('home-issue-list');
    if (!issueList) return;
    loadHomeTrackingReports();

    issueList.innerHTML = '';
    // Tracking 진행중(정상화 미완료) 작업 전체 표시 (경과일 제한 없음)
    const allItems = typeof window.collectTrackingItems === 'function' ? window.collectTrackingItems() : [];

    // 사업장(그룹) 필터 옵션 갱신 (현재 Tracking 항목에 있는 사업장 + 계정 사업장)
    const accountSite = getHomeIssueAccountSite();
    if (!homeIssueSiteFilterInit && sessionStorage.getItem('isLoggedIn') === 'true') {
        homeIssueSiteFilter = accountSite;
        homeIssueSiteFilterInit = true;
    }
    const siteSet = new Set(allItems.map(it => getHomeIssueSiteGroup(it.site)).filter(Boolean));
    if (accountSite) siteSet.add(accountSite);
    const sites = [...siteSet].sort((a, b) => String(a).localeCompare(String(b), 'ko'));
    if (homeIssueSiteFilter && !sites.includes(homeIssueSiteFilter)) homeIssueSiteFilter = '';
    const siteSel = document.getElementById('home-issue-site');
    if (siteSel) {
        siteSel.innerHTML = '<option value="">전체 사업장</option>' +
            sites.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
        siteSel.value = homeIssueSiteFilter;
    }
    const sortSel = document.getElementById('home-issue-sort');
    if (sortSel) sortSel.value = localStorage.getItem('home_issue_sort') === 'due' ? 'due' : 'down';

    const items = homeIssueSiteFilter ? allItems.filter(it => getHomeIssueSiteGroup(it.site) === homeIssueSiteFilter) : allItems;

    const countEl = document.getElementById('home-issue-count');
    if (countEl) countEl.textContent = homeIssueSiteFilter ? `(${items.length}/${allItems.length})` : `(${items.length})`;

    if (items.length === 0) {
        issueList.innerHTML = `<li class="list-empty-msg">Tracking 중인 정상화 미완료 작업이 없습니다.</li>`;
        return;
    }

    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    // 정렬: 장기 Down순(경과일 많은 순) / 조치 예정일순(빠른 날짜 순, 미입력은 뒤로)
    const sortMode = localStorage.getItem('home_issue_sort') === 'due' ? 'due' : 'down';
    const byDays = (a, b) => (Number(b.days) || 0) - (Number(a.days) || 0);
    items.forEach(item => { item._dueDate = getHomeTrackingDueDate(item.site, item.equipKey, item.familyId); });
    if (sortMode === 'due') {
        const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
        items.sort((a, b) => {
            const da = isDate(a._dueDate), db = isDate(b._dueDate);
            if (da && db && a._dueDate !== b._dueDate) return a._dueDate < b._dueDate ? -1 : 1;
            if (da !== db) return da ? -1 : 1;
            return byDays(a, b);
        });
    } else {
        items.sort(byDays);
    }

    items.forEach(item => {
        const { site, equipKey, parentLog, level } = item;
        const info = formatEquipDisplayInfo(site, equipKey, equipmentModels);
        // 조치 예정일 (Tracking 레포트 협의 사항)
        // - 입력: 주황색 날짜 / 경과: 빨간색 날짜 (D+N) / 미입력: 주황색 '미입력'
        const dueDate = item._dueDate;
        let dueText = '-';
        let dueHtml = '-';
        let isDueOver = false;
        if (dueDate === '') {
            dueText = '미입력';
            dueHtml = '<span style="color: var(--c-orange); font-weight: bold;">미입력</span>';
        } else if (dueDate) {
            const overDays = getDueOverDays(dueDate);
            isDueOver = overDays > 0;
            dueText = overDays > 0 ? `${dueDate} (D+${overDays})` : dueDate;
            dueHtml = overDays > 0
                ? `<span style="color: var(--c-red); font-weight: bold;">${escapeHtml(dueText)}</span>`
                : `<span style="color: var(--c-orange); font-weight: bold;">${escapeHtml(dueText)}</span>`;
        }
        const metaText = `최초 발생 ${item.startDate || '-'} · 조치 예정일 ${dueText}`;
        const metaHtml = `${escapeHtml(`최초 발생 ${item.startDate || '-'} · 조치 예정일 `)}${dueHtml}`;

        const li = document.createElement('li');
        li.className = 'upcoming-item';
        // 조치 예정일 경과 시 좌측 바 빨간색
        li.style.borderLeft = `4px solid ${isDueOver ? 'var(--c-red)' : level.color}`;
        li.innerHTML = `
            <div style="font-size: 12px; font-weight: 800; color: ${level.color}; min-width: 52px; flex-shrink: 0;">D+${item.days}</div>
            <div style="display: flex; flex-direction: column; gap: 4px; overflow: hidden; flex: 1; min-width: 0;">
                <span style="font-size: 13px; font-weight: bold; color: var(--c-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${info.fullTitle}">${info.mainInfo} <span class="equip-serial">${info.subInfo}</span></span>
                <span style="font-size: 11px; color: var(--c-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(metaText)}">${metaHtml}</span>
            </div>
        `;

        li.onclick = () => {
            if (typeof window.openExtraWorkHistoryModal === 'function') {
                window.openExtraWorkHistoryModal(site, equipKey, parentLog.id, { hideMove: true });
            } else {
                window.location.href = '/tracking';
            }
        };

        issueList.appendChild(li);
    });
}
window.populateEquipmentIssues = populateEquipmentIssues;

// [삭제] 운영관리 '장비 정보' 카드 삭제로 모바일 카드 높이 맞춤 코드 제거
