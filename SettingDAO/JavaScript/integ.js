/* ==========================================================================
   1. 전역 변수 및 초기화 (Global State)
   ========================================================================== */
let integEquipSelectedGroup = null;
let integSetupSelectedSite = null;
let integSelectedSite = null;
let integSelectedType = null;

// [추가] 통합 관리 대시보드 HTML 템플릿 동적 주입 (HTML 파일 직접 수정 없이 자동 적용)
(function injectIntegTemplates() {
    if (!document.getElementById('integ-basic-bar-template')) {
        const t1 = document.createElement('template');
        t1.id = 'integ-basic-bar-template';
        t1.innerHTML = `
            <div class="bar-group integ-bar-group">
                <div class="bar-value integ-bar-value"></div>
                <div class="bar integ-bar"></div>
                <div class="bar-label integ-bar-label"></div>
            </div>
        `;
        document.body.appendChild(t1);
    }
    if (!document.getElementById('integ-md-bar-template')) {
        const t2 = document.createElement('template');
        t2.id = 'integ-md-bar-template';
        t2.innerHTML = `
            <div class="bar-group integ-bar-group">
                <div class="bar-value integ-bar-value"></div>
                <div class="integ-bar-wrapper">
                    <div class="bar-total integ-bar-total"></div>
                    <div class="bar integ-bar"></div>
                </div>
                <div class="bar-label integ-bar-label"></div>
            </div>
        `;
        document.body.appendChild(t2);
    }
})();

// 전역 함수 노출
window.updateIntegratedDashboard = updateIntegratedDashboard;
window.toggleIntegSetupPeriodMode = toggleIntegSetupPeriodMode;
window.renderIntegSetupSiteStats = renderIntegSetupSiteStats;
window.renderIntegMaintStats = renderIntegMaintStats;
window.toggleIntegPeriodMode = toggleIntegPeriodMode;

/* ==========================================================================
   2. 메인 업데이트 로직 (Main Update Logic)
   ========================================================================== */
function updateIntegratedDashboard() {
    try {
        // 기간 컨트롤이 비어있을 경우 초기화
        if (!document.getElementById('integ-setup-month').value) {
            initDateControls();
        }

        // 데이터 로드
        let rawData = JSON.parse(localStorage.getItem('device_data')) || {};
        let data = (typeof getDashboardData === 'function') ? getDashboardData() : (rawData.equipments || rawData);
        const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};

        let setupCount = 0;
        let setupEquips = [];
        let completedEquips = [];
        let summaryActiveCount = 0;
        let summaryCompletedCount = 0;

        const allSiteCounts = {};
        let totalActiveAll = 0;

        // 기간 필터 설정
        const periodTypeEl = document.getElementById('integ-setup-period-type');
        const periodType = periodTypeEl ? periodTypeEl.value : 'month';
        let targetStart = null;
        let targetEnd = null;

        if (periodType === 'year') {
            const yearSelect = document.getElementById('integ-setup-year');
            const year = yearSelect ? parseInt(yearSelect.value) : new Date().getFullYear();
            targetStart = new Date(year, 0, 1);
            targetEnd = new Date(year, 11, 31, 23, 59, 59);
        } else if (periodType === 'custom') {
            const startInput = document.getElementById('integ-setup-start');
            const endInput = document.getElementById('integ-setup-end');
            if (startInput && endInput && startInput.value && endInput.value) {
                const [sy, sm, sd] = startInput.value.split('-').map(Number);
                const [ey, em, ed] = endInput.value.split('-').map(Number);
                targetStart = new Date(sy, sm - 1, sd);
                targetEnd = new Date(ey, em - 1, ed, 23, 59, 59);
            } else {
                const now = new Date();
                targetStart = new Date(now.getFullYear(), now.getMonth(), 1);
                targetEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
            }
        } else {
            const monthInput = document.getElementById('integ-setup-month');
            let date = new Date();
            if (monthInput && monthInput.value) {
                const [y, m] = monthInput.value.split('-').map(Number);
                date = new Date(y, m - 1, 1);
            }
            targetStart = new Date(date.getFullYear(), date.getMonth(), 1);
            targetEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
        }

        // 데이터 집계
        Object.keys(data).forEach(site => {
            let groupName = typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : '기타사업장';
            if (data[site] && Array.isArray(data[site])) {
                data[site].forEach(equip => {
                    const equipKey = `${site}::${equip}`;
                    const detailData = setupData[equipKey];

                    let isSetup = false;
                    let progress = 0;
                    let completionDate = "";

                    // 셋업 기간 필터링 검사
                    if (detailData && detailData.setupDetails && detailData.setupDetails.length > 0) {
                        const completeItem = detailData.setupDetails.find(d => d.content === '셋업 완료');
                        if (completeItem && completeItem.startDate) {
                            let overlaps = false;
                            const firstItem = detailData.setupDetails.find(d => d.startDate);
                            const setupStart = firstItem ? new Date(firstItem.startDate) : new Date(completeItem.startDate);

                            if (completeItem.completed && completeItem.date) {
                                const setupEnd = new Date(completeItem.date);
                                if (setupStart <= targetEnd && setupEnd >= targetStart) overlaps = true;
                            } else {
                                if (setupStart <= targetEnd) overlaps = true;
                            }

                            if (overlaps) {
                                isSetup = true;
                                if (completeItem.completed) completionDate = completeItem.date;
                                const totalTasks = detailData.setupDetails.length;
                                const completedTasks = detailData.setupDetails.filter(t => t.completed).length;
                                progress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
                            }
                        }
                    }

                    if (isSetup) {
                        if (!equip.startsWith('기타(ETC)')) {
                            setupCount++;

                            // 막대그래프용 데이터 (완료 포함)
                            allSiteCounts[groupName] = (allSiteCounts[groupName] || 0) + 1;
                            totalActiveAll++;

                            if (progress === 100) {
                                summaryCompletedCount++;
                            } else {
                                summaryActiveCount++;
                            }

                            if (!integSetupSelectedSite || integSetupSelectedSite === groupName) {
                                if (progress === 100) {
                                    const equipStatus = (detailData.setup && detailData.setup.equipStatus) ? detailData.setup.equipStatus : '';
                                    completedEquips.push({ site, equip, progress, date: completionDate, equipStatus: equipStatus });
                                } else {
                                    setupEquips.push({ site, equip, progress });
                                }
                            }
                        }
                    }
                });
            }
        });

        // 셋업 요약 텍스트 업데이트
        const setupSummaryEl = document.getElementById('integ-setup-summary');
        if (setupSummaryEl) {
            setupSummaryEl.textContent = `(전체 : ${setupCount}, 진행중 : ${summaryActiveCount}, 완료 : ${summaryCompletedCount})`;
        }

        // [1단계 복구] 장비 통합 현황 렌더링
        renderIntegEquipStats(data);

        // [2단계 복구] 셋업 현황 렌더링
        renderIntegSetupBarChart(allSiteCounts, totalActiveAll);
        renderIntegSetupSiteStats();
        renderIntegSetupList(setupEquips);
        renderIntegCompletedList(completedEquips);

        // [3단계 복구] 운영 현황 렌더링
        renderIntegMaintStats(data);
    } catch (error) {
        console.error("Integrated Dashboard Rendering Error:", error);
    }
}

function initDateControls() {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const startDate = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(currentYear, now.getMonth() + 1, 0).getDate();
    const endDate = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    // 월간/연간/사용자지정 입력창 초기화
    ['integ-setup-month', 'integ-maint-month'].forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.value) el.value = currentMonth;
    });

    ['integ-setup-year', 'integ-maint-year'].forEach(id => {
        const el = document.getElementById(id);
        if (el && el.options.length === 0) {
            for (let y = currentYear; y >= currentYear - 5; y--) {
                const opt = document.createElement('option');
                opt.value = y;
                opt.text = y + '년';
                el.appendChild(opt);
            }
        }
    });

    const startInput = document.getElementById('integ-setup-start');
    const endInput = document.getElementById('integ-setup-end');
    const maintStart = document.getElementById('integ-maint-start');
    const maintEnd = document.getElementById('integ-maint-end');
    if (startInput && !startInput.value) startInput.value = startDate;
    if (endInput && !endInput.value) endInput.value = endDate;
    if (maintStart && !maintStart.value) maintStart.value = startDate;
    if (maintEnd && !maintEnd.value) maintEnd.value = endDate;
}

/* ==========================================================================
   3. 장비 통합 현황 섹션 (Equipment Integration Section)
   ========================================================================== */
function renderIntegEquipStats(data) {
    const siteChartEl = document.getElementById('integ-equip-site-chart');
    const modelChartEl = document.getElementById('integ-equip-model-chart');
    const summaryEl = document.getElementById('integ-equip-summary');

    if (!siteChartEl || !modelChartEl) return;

    const groupCounts = {
        'SEC': { total: 0, setup: 0 },
        'SKH 이천': { total: 0, setup: 0 },
        'SKH 청주': { total: 0, setup: 0 },
        '기타사업장': { total: 0, setup: 0 },
        'SCS 서안': { total: 0, setup: 0 },
        'SKH 우시': { total: 0, setup: 0 },
        '기타 해외': { total: 0, setup: 0 },
        '개발': { total: 0, setup: 0 },
        '기타': { total: 0, setup: 0 }
    };
    const modelCounts = {};
    const allModels = new Set();
    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    let totalEquipCount = 0;
    let actualSiteCount = 0;
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    // 데이터 집계
    Object.keys(data).forEach(site => {
        if (data[site] && Array.isArray(data[site])) {
            const validEquips = data[site].filter(e => {
                if (e.startsWith('기타(ETC)')) return false;
                const dKey = `details_${site}_${e}`;
                const dData = JSON.parse(localStorage.getItem(dKey));
                const eqStatus = (dData && dData.setup && dData.setup.equipStatus) ? dData.setup.equipStatus : '';
                return eqStatus !== '폐기 장비';
            });

            if (validEquips.length > 0) {
                actualSiteCount++;

                let groupName = typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : '기타사업장';
                if (!groupCounts[groupName]) groupCounts[groupName] = { total: 0, setup: 0 };

                validEquips.forEach(equip => {
                    totalEquipCount++;
                    groupCounts[groupName].total++;

                    const model = equip.split('::')[0]; // 장비명(모델) 추출

                    const matchedModel = equipmentModels.find(m => m.name === model);
                    const displayModel = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : model;

                    allModels.add(model);

                    let isSetupEquip = false;
                    // 셋업 중인 장비 개수 파악
                    const equipKey = `${site}::${equip}`;
                    const detailData = setupData[equipKey];
                    if (detailData && detailData.setupDetails) {
                        const completeItem = detailData.setupDetails.find(d => d.content === '셋업 완료');
                        if (completeItem && completeItem.startDate && !completeItem.completed) {
                            isSetupEquip = true;
                            groupCounts[groupName].setup++;
                        }
                    }

                    // 그룹(사업장) 기반으로 모델 필터링 적용
                    if (!integEquipSelectedGroup || integEquipSelectedGroup === groupName) {
                        if (!modelCounts[displayModel]) modelCounts[displayModel] = { total: 0, setup: 0 };
                        modelCounts[displayModel].total++;
                        if (isSetupEquip) {
                            modelCounts[displayModel].setup++;
                        }
                    }
                });
            }
        }
    });

    // 요약 정보 텍스트 갱신
    if (summaryEl) {
        // [수정] 장비 모델 관리에 등록된 전체 모델 수를 표시 (등록된 값이 없으면 실 사용 모델 수로 대체)
        const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
        const modelCount = equipmentModels.length > 0 ? equipmentModels.length : allModels.size;

        summaryEl.textContent = `(사업장 : ${actualSiteCount}, 장비 모델 : ${modelCount}, 장비수 : ${totalEquipCount})`;
    }

    // 1. 그룹 별 장비 현황 차트 렌더링 (장비 수 내림차순 정렬)
    const sortedGroupCounts = Object.entries(groupCounts)
        .filter(([, v]) => v.total > 0) // 장비가 1대 이상 있는 그룹만 표시
        .sort(([, a], [, b]) => b.total - a.total)
        .reduce((r, [k, v]) => ({ ...r, [k]: v }), {});

    const groupGradients = {
        'SEC': 'linear-gradient(to top, #034EA2, #4a8eff)',
        'SKH 이천': 'linear-gradient(to top, #eb371f, #ff7b72)',
        'SKH 청주': 'linear-gradient(to top, #F37021, #ff9e66)',
        '기타사업장': 'linear-gradient(to top, #8957e5, #a371f7)',
        'SCS 서안': 'linear-gradient(to top, #0096D6, #66c2ff)',
        'SKH 우시': 'linear-gradient(to top, #d29922, #e3b341)',
        '기타 해외': 'linear-gradient(to top, #00a8a8, #33d1d1)',
        '개발': 'linear-gradient(to top, #db61a2, #f778ba)',
        '기타': 'linear-gradient(to top, #1b7c83, #3fb950)'
    };

    renderChartWithAxis(siteChartEl, sortedGroupCounts, groupGradients, (key) => {
        integEquipSelectedGroup = (integEquipSelectedGroup === key) ? null : key;
        renderIntegEquipStats(data);
    }, integEquipSelectedGroup);

    // 2. 모델 별 장비 현황 차트 렌더링 (장비 수 내림차순 정렬)
    const sortedModelCounts = Object.entries(modelCounts)
        .filter(([, v]) => v.total > 0)
        .sort(([, a], [, b]) => b.total - a.total)
        .reduce((r, [k, v]) => ({ ...r, [k]: v }), {});

    const modelColors = [
        'linear-gradient(to top, #1f6feb, #58a6ff)',
        'linear-gradient(to top, #238636, #3fb950)',
        'linear-gradient(to top, #d29922, #e3b341)',
        'linear-gradient(to top, #8957e5, #a371f7)',
        'linear-gradient(to top, #da3633, #ff7b72)',
        'linear-gradient(to top, #f0883e, #ffa657)',
        'linear-gradient(to top, #3fb950, #56d364)',
        'linear-gradient(to top, #a371f7, #bc8cff)'
    ];
    renderChartWithAxis(modelChartEl, sortedModelCounts, modelColors);
}

/* ==========================================================================
   4. 셋업 현황 섹션 (Setup Dashboard Section)
   ========================================================================== */
function renderIntegSetupBarChart(siteCounts, totalCount) {
    const chartEl = document.getElementById('integ-setup-site-bar-chart');
    if (!chartEl) return;
    chartEl.innerHTML = '';

    const dataItems = [{ name: '전체', count: totalCount }];
    Object.keys(siteCounts).forEach(site => {
        dataItems.push({ name: site, count: siteCounts[site] });
    });

    const sortedSites = dataItems.slice(1).sort((a, b) => b.count - a.count);
    const finalData = [dataItems[0], ...sortedSites];

    const maxVal = Math.max(...finalData.map(d => d.count));
    let yAxisMax = 10;
    if (maxVal > 10) yAxisMax = Math.ceil(maxVal / 5) * 5;

    finalData.forEach((item, index) => {
        const isTotal = item.name === '전체';
        const count = item.count;
        const maxBarHeight = 180;
        const barHeight = yAxisMax > 0 ? (count / yAxisMax) * maxBarHeight : 0;
        const bgStyle = window.getSiteGradient ? window.getSiteGradient(item.name) : '#8957e5';

        const isActive = (integSetupSelectedSite === item.name) || (isTotal && !integSetupSelectedSite);
        const activeClass = isActive ? 'active' : '';

        const barGroup = document.createElement('div');
        barGroup.className = 'bar-group integ-bar-group';
        if (integSetupSelectedSite && !isActive) barGroup.classList.add('faded');

        const tpl = typeof window.getTemplateContent === 'function' ? window.getTemplateContent('integ-basic-bar-template') : null;
        if (tpl) {
            barGroup.innerHTML = tpl.querySelector('.bar-group').innerHTML;
            barGroup.querySelector('.bar-value').innerHTML = count;
            const bar = barGroup.querySelector('.bar');
            if (activeClass) bar.classList.add(activeClass);
            bar.style.height = `${barHeight}px`;
            bar.style.background = bgStyle;
            const barLabel = barGroup.querySelector('.bar-label');
            barLabel.textContent = item.name;
            barLabel.title = item.name;
        }

        barGroup.onclick = () => {
            integSetupSelectedSite = isTotal ? null : (integSetupSelectedSite === item.name ? null : item.name);
            updateIntegratedDashboard();
        };

        barGroup.style.cursor = 'pointer';
        chartEl.appendChild(barGroup);
    });
}

function renderIntegSetupSiteStats() {
    const chartEl = document.getElementById('integ-setup-site-chart');
    const centerText = document.getElementById('integ-setup-site-center');
    const completeChartEl = document.getElementById('integ-setup-complete-chart');
    const completeCenterText = document.getElementById('integ-setup-complete-center');
    const doneChartEl = document.getElementById('integ-setup-done-chart');
    const doneCenterText = document.getElementById('integ-setup-done-center');

    if (!chartEl) return;

    const periodTypeEl = document.getElementById('integ-setup-period-type');
    const periodType = periodTypeEl ? periodTypeEl.value : 'month';
    let targetStart = null;
    let targetEnd = null;

    if (periodType === 'year') {
        const yearSelect = document.getElementById('integ-setup-year');
        const year = yearSelect ? parseInt(yearSelect.value) : new Date().getFullYear();
        targetStart = new Date(year, 0, 1);
        targetEnd = new Date(year, 11, 31, 23, 59, 59);
    } else {
        const monthInput = document.getElementById('integ-setup-month');
        let date = new Date();
        if (monthInput && monthInput.value) {
            const [y, m] = monthInput.value.split('-').map(Number);
            date = new Date(y, m - 1, 1);
        }
        targetStart = new Date(date.getFullYear(), date.getMonth(), 1);
        targetEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
    }

    const setupData = JSON.parse(localStorage.getItem('setup_data')) || {};
    const siteCounts = {};
    const completedSiteCounts = {};
    let totalForRate = 0;
    let completedCount = 0;
    let activeCount = 0;

    Object.keys(setupData).forEach(key => {
        const parts = key.split('::');
        const site = parts[0];
        let groupName = typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : '기타사업장';
        const data = setupData[key];

        if (integSetupSelectedSite && groupName !== integSetupSelectedSite) return;

        if (data && data.setupDetails) {
            let hasActivity = false;
            const completeItem = data.setupDetails.find(d => d.content === '셋업 완료');

            if (completeItem && completeItem.startDate) {
                const firstItem = data.setupDetails.find(d => d.startDate);
                const setupStart = firstItem ? new Date(firstItem.startDate) : new Date(completeItem.startDate);

                if (completeItem.completed && completeItem.date) {
                    const setupEnd = new Date(completeItem.date);
                    if (setupStart <= targetEnd && setupEnd >= targetStart) hasActivity = true;
                } else {
                    if (setupStart <= targetEnd) hasActivity = true;
                }
            }

            if (hasActivity) {
                totalForRate++;
                if (completeItem && completeItem.completed) {
                    completedCount++;
                    completedSiteCounts[groupName] = (completedSiteCounts[groupName] || 0) + 1;
                } else {
                    activeCount++;
                    siteCounts[groupName] = (siteCounts[groupName] || 0) + 1;
                }
            }
        }
    });

    renderDonutChart(chartEl, centerText, siteCounts, activeCount, 'Active');

    if (completeChartEl && completeCenterText) {
        if (totalForRate === 0) {
            completeChartEl.style.background = '';
            completeCenterText.innerHTML = `<div class="chart-center-label">Complete</div><div class="chart-center-value">0%</div>`;
        } else {
            const completeRate = (completedCount / totalForRate) * 100;
            const completeDeg = (completedCount / totalForRate) * 360;
            completeChartEl.style.background = `conic-gradient(#238636 0deg ${completeDeg}deg, var(--c-border) ${completeDeg}deg 360deg)`;
            completeCenterText.innerHTML = `<div class="chart-center-label">Complete Rate</div><div class="chart-center-value">${Math.round(completeRate)}%</div>`;
        }
    }

    renderDonutChart(doneChartEl, doneCenterText, completedSiteCounts, completedCount, 'Done');
}

function renderDonutChart(chartEl, centerText, counts, total, label) {
    if (!chartEl) return;
    if (total === 0) {
        chartEl.style.background = '';
        if (centerText) centerText.innerHTML = `<div class="chart-center-label">${label}</div><div class="chart-center-value">0</div>`;
    } else {
        let gradientStr = '';
        let currentDeg = 0;
        const sorted = Object.keys(counts).map(k => ({ name: k, count: counts[k] })).sort((a, b) => b.count - a.count);

        sorted.forEach((item) => {
            const color = window.getSiteColor ? window.getSiteColor(item.name) : '#1f6feb';
            const deg = (item.count / total) * 360;
            gradientStr += `${color} ${currentDeg}deg ${currentDeg + deg}deg, `;
            currentDeg += deg;
        });

        chartEl.style.background = `conic-gradient(${gradientStr.slice(0, -2)})`;
        if (centerText) centerText.innerHTML = `<div class="chart-center-label">${label}</div><div class="chart-center-value">${total}</div>`;
    }
}

function renderIntegSetupList(list) {
    const listEl = document.getElementById('integ-setup-detail-list');
    const titleEl = document.getElementById('integ-setup-active-title');
    if (titleEl) titleEl.textContent = `셋업 진행 장비 (${list.length})`;
    if (!listEl) return;
    listEl.innerHTML = '';

    if (list.length === 0) {
        listEl.innerHTML = '<li class="list-empty-msg">진행 중인 셋업이 없습니다.</li>';
        return;
    }

    list.sort((a, b) => b.progress - a.progress);
    renderGenericSetupList(listEl, list, false);
}

function renderIntegCompletedList(list) {
    const listEl = document.getElementById('integ-setup-complete-list');
    const titleEl = document.getElementById('integ-setup-complete-title');
    if (titleEl) titleEl.textContent = `셋업 완료 장비 (${list.length})`;
    if (!listEl) return;
    listEl.innerHTML = '';

    if (list.length === 0) {
        listEl.innerHTML = '<li class="list-empty-msg">완료된 장비 없음</li>';
        return;
    }

    list.sort((a, b) => a.equip.localeCompare(b.equip));
    renderGenericSetupList(listEl, list, true);
}

function toggleIntegSetupPeriodMode() {
    const type = document.getElementById('integ-setup-period-type').value;
    const elements = {
        'month': document.getElementById('integ-setup-month'),
        'year': document.getElementById('integ-setup-year'),
        'custom': [document.getElementById('integ-setup-start'), document.getElementById('integ-setup-end'), document.getElementById('integ-setup-tilde')]
    };

    Object.values(elements).flat().forEach(el => { if (el) el.style.display = 'none'; });

    if (type === 'month') elements['month'].style.display = 'inline-block';
    else if (type === 'year') elements['year'].style.display = 'inline-block';
    else if (type === 'custom') elements['custom'].forEach(el => el.style.display = 'inline-block');

    document.getElementById('integ-setup-title-period').textContent = type === 'month' ? '월간' : (type === 'year' ? '연간' : '기간별');
    updateIntegratedDashboard();
}

/* ==========================================================================
   5. 운영 관리 현황 섹션 (Maintenance Dashboard Section)
   ========================================================================== */
async function renderIntegMaintStats(mainData) {
    if (!mainData || Object.keys(mainData).length === 0) {
        let rawData = JSON.parse(localStorage.getItem('device_data')) || {};
        mainData = (typeof getDashboardData === 'function') ? getDashboardData() : (rawData.equipments || rawData);
    }

    const progressChartEl = document.getElementById('integ-maint-site-chart');
    const mdChartEl = document.getElementById('integ-maint-type-chart');

    const listEl = document.getElementById('integ-maint-item-list-container');
    const itemChartEl = document.getElementById('integ-maint-item-chart-row');
    if (listEl) listEl.style.display = 'none';

    if (progressChartEl) {
        const siteTitleEl = progressChartEl.closest('.status-group').querySelector('.status-group-title');
        if (siteTitleEl) siteTitleEl.textContent = '사업장별 작업 진행률';
    }

    if (mdChartEl) {
        const typeTitleEl = mdChartEl.closest('.status-group').querySelector('.status-group-title');
        if (typeTitleEl) typeTitleEl.textContent = '사업장별 공수(M/D) 현황';
    }

    // [수정] 작업 진행률, 공수 현황, 작업 구분별 현황 3개의 카드를 가로 한 줄에 1:1:1 비율로 배치
    if (progressChartEl && mdChartEl && itemChartEl) {
        const pGroup = progressChartEl.closest('.status-group');
        const mGroup = mdChartEl.closest('.status-group');
        const iGroup = itemChartEl.closest('.status-group');
        if (pGroup && mGroup && iGroup) {
            if (!pGroup.parentElement.classList.contains('integ-maint-charts-row')) {
                const wrapper = document.createElement('div');
                wrapper.className = 'integ-maint-charts-row';
                pGroup.parentElement.insertBefore(wrapper, pGroup);
                wrapper.appendChild(pGroup);
                wrapper.appendChild(mGroup);
                wrapper.appendChild(iGroup);
            }

            // 1:1:1 비율 할당
            pGroup.style.flex = '1';
            mGroup.style.flex = '1';
            iGroup.style.flex = '1';
        }
    }

    const periodTypeEl = document.getElementById('integ-period-type');
    const periodType = periodTypeEl ? periodTypeEl.value : 'month';

    let dateCheckFn = null;
    let targetStart = null;
    let targetEnd = null;

    if (periodType === 'year') {
        const yearSelect = document.getElementById('integ-maint-year');
        const targetPrefix = (yearSelect && yearSelect.value) ? yearSelect.value : new Date().getFullYear().toString();
        dateCheckFn = (d) => d && d.startsWith(targetPrefix);
        targetStart = new Date(targetPrefix, 0, 1);
        targetEnd = new Date(targetPrefix, 11, 31, 23, 59, 59);
    } else if (periodType === 'custom') {
        const startInput = document.getElementById('integ-maint-start');
        const endInput = document.getElementById('integ-maint-end');

        if (startInput && endInput && startInput.value && endInput.value) {
            targetStart = new Date(startInput.value);
            targetEnd = new Date(endInput.value);
            targetEnd.setHours(23, 59, 59, 999);
        }

        dateCheckFn = (d) => {
            if (!d || !targetStart || !targetEnd) return false;
            const itemDate = new Date(d);
            return itemDate >= targetStart && itemDate <= targetEnd;
        };
    } else {
        const monthPicker = document.getElementById('integ-maint-month');
        const targetPrefix = (monthPicker && monthPicker.value) ? monthPicker.value : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
        dateCheckFn = (d) => d && d.startsWith(targetPrefix);
        const [y, m] = targetPrefix.split('-').map(Number);
        targetStart = new Date(y, m - 1, 1);
        targetEnd = new Date(y, m, 0, 23, 59, 59);
    }

    // [추가] 고른 기간이 최근 기간 밖이면 그 기간 이력을 먼저 받음
    if (targetStart && targetEnd && typeof window.ensureLogsRange === 'function') {
        const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (!window.isLogsRangeReady(fmt(targetStart), fmt(targetEnd))) await window.ensureLogsRange(fmt(targetStart), fmt(targetEnd));
    }

    // [추가] 해당 월(기간)의 평일(월~금) 일수 계산
    let workingDays = 0;
    if (targetStart && targetEnd) {
        let tempDate = new Date(targetStart);
        tempDate.setHours(0, 0, 0, 0);
        while (tempDate <= targetEnd) {
            const day = tempDate.getDay();
            if (day !== 0 && day !== 6) workingDays++;
            tempDate.setDate(tempDate.getDate() + 1);
        }
    }

    // [수정] 공통 헬퍼 함수를 통해 작업자 목록과 관리자 제외 목록 일관되게 적용
    const workers = await window.fetchWorkerNames();
    const siteWorkerCounts = { 'SEC': 0, 'SKH 이천': 0, 'SKH 청주': 0, '기타사업장': 0, 'SCS 서안': 0, 'SKH 우시': 0, '기타 해외': 0, '개발': 0, '기타': 0 };

    workers.forEach(w => {
        if (typeof w === 'object' && w !== null) {
            if (window.adminNamesCache && window.adminNamesCache.has(w.name)) {
                return; // 총 공수(모수) 계산 인원수에서 관리자 제외
            }
        }

        // [수정] 사업장 기준이 아닌 소속(Department) 기준으로 총 공수(인원) 계산 매핑
        const deptToGroupMap = {
            '운영1팀(삼성)': 'SEC',
            '운영1팀(이천)': 'SKH 이천',
            '운영1팀(청주)': 'SKH 청주',
            '운영1팀(본사)': '기타사업장',
            '해외(서안)': 'SCS 서안',
            '해외(우시)': 'SKH 우시',
            '서안': 'SCS 서안',   // 사업부 '중국법인' 하위 소속
            '우시': 'SKH 우시',
            '해외(기타)': '기타 해외',
            '기타 해외': '기타 해외',
            '기타': '기타'
        };
        const wDept = (typeof w === 'object' && w !== null) ? (w.department || '').trim() : '';
        let groupName = deptToGroupMap[wDept];

        if (groupName && siteWorkerCounts[groupName] !== undefined) {
            siteWorkerCounts[groupName]++;
        }
    });

    const calcValidMd = (workerStr, mdVal) => {
        return typeof window.calcValidMd === 'function' ? window.calcValidMd(workerStr, mdVal) : mdVal;
    };

    const groupStats = {
        'SEC': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['SEC'] || 0) },
        'SKH 청주': { total: 0, completed: 0, md: 0, totalMd: workingDays * siteWorkerCounts['SKH 청주'] },
        'SKH 이천': { total: 0, completed: 0, md: 0, totalMd: workingDays * siteWorkerCounts['SKH 이천'] },
        '기타사업장': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['기타사업장'] || 0) },
        'SCS 서안': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['SCS 서안'] || 0) },
        'SKH 우시': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['SKH 우시'] || 0) },
        '기타 해외': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['기타 해외'] || 0) },
        '개발': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['개발'] || 0) },
        '기타': { total: 0, completed: 0, md: 0, totalMd: workingDays * (siteWorkerCounts['기타'] || 0) }
    };

    const typeCounts = { '정기': 0, '비정기': 0, '고객대응': 0, '용액제조': 0, '온라인점검': 0 };

    // [수정] SORT와 100% 동일한 집계를 위해 SORT와 일치하는 완료 작업 목록 수집 맵
    const sortMatchedGroupMap = new Map();

    Object.keys(mainData).forEach(site => {
        if (mainData[site] && Array.isArray(mainData[site])) {
            let groupName = typeof window.getSiteGroupName === 'function' ? window.getSiteGroupName(site) : '기타사업장';
            if (!groupStats[groupName]) groupStats[groupName] = { total: 0, completed: 0, md: 0 };

            // [수정] 캘린더의 통계 기준과 일치하도록 세부 항목(content) 단위가 아닌 그룹(블록) 단위로 먼저 묶어줌
            const groupMap = new Map();

            mainData[site].forEach(equip => {
                const key = `details_${site}_${equip}`;
                const detailData = JSON.parse(localStorage.getItem(key));
                if (!detailData) return;

                // 셋업 장비 및 폐기 장비는 운영 현황 통계에서 제외
                const equipStatus = (detailData.setup && detailData.setup.equipStatus) ? detailData.setup.equipStatus : '';
                if (equipStatus === '셋업 장비' || equipStatus === '폐기 장비') return;

                if (detailData.logs) {
                    detailData.logs.forEach(l => {
                        if (l.detailType !== '일정변경' && dateCheckFn(l.date)) {
                            if (l.content && l.content.startsWith('[변경]')) return;

                            const isExtraWork = !!l.originalLogId;
                            const type = l.type || '정기';
                            // [수정] 비정기 작업은 개별 독립 작업이므로 l.id를 포함하여 각각 고유하게 유지
                            const groupKey = (type === '비정기')
                                ? `${site}::${equip}::${l.date}::true::${type}::${l.id}`
                                : `${site}::${equip}::${l.date}::true::${type}::${isExtraWork}`;

                            if (!groupMap.has(groupKey)) {
                                groupMap.set(groupKey, {
                                    isCompleted: true,
                                    type: type,
                                    worker: l.worker,
                                    md: parseFloat(l.md) || 0
                                });
                            }
                        }
                    });
                }

                if (detailData.maint) {
                    detailData.maint.forEach(m => {
                        if (dateCheckFn(m.scheduledDate)) {
                            const isDone = detailData.logs && detailData.logs.some(l => l.date === m.scheduledDate && (l.content || '').includes(m.content || ''));
                            if (isDone) return;

                            const isExtraWork = !!m.originalLogId;
                            const type = m.type || '정기';
                            // [수정] 비정기 작업은 개별 독립 작업이므로 m.id를 포함하여 각각 고유하게 유지
                            const groupKey = (type === '비정기')
                                ? `${site}::${equip}::${m.scheduledDate}::false::${type}::${m.id}`
                                : `${site}::${equip}::${m.scheduledDate}::false::${type}::${isExtraWork}`;

                            if (!groupMap.has(groupKey)) {
                                groupMap.set(groupKey, {
                                    isCompleted: false,
                                    type: type,
                                    worker: m.worker,
                                    md: parseFloat(m.md) || 0
                                });
                            }
                        }
                    });
                }

                // [추가] SORT와 100% 동일한 방식으로 완료된 작업 목록 수집 (SORT의 checkItemMatch + groupedResultsMap 로직)
                if (detailData.logs && equipStatus !== '셋업 장비') {
                    detailData.logs.forEach(l => {
                        const itemDate = l.date;
                        if (!itemDate || !dateCheckFn(itemDate)) return;
                        if (l.detailType === '일정변경') return;
                        if (l.content && l.content.startsWith('[변경]')) return;

                        // SORT와 동일: 셋업 물품 제외
                        const rawItemsList = typeof window.splitSafetyContent === 'function' ? window.splitSafetyContent(l.content || '') : (l.content || '').split(',').map(s => s.trim());
                        let hasNonSetupItem = false;
                        for (const rawItem of rawItemsList) {
                            let itemCostType = l.costType || l.itemCost || '';
                            const itemCostMatch = rawItem.match(/^\[(.*?)\]/);
                            if (itemCostMatch) itemCostType = itemCostMatch[1];
                            if (itemCostType !== '무상(셋업)' && !itemCostType.includes('셋업')) {
                                hasNonSetupItem = true;
                                break;
                            }
                        }
                        if (!hasNonSetupItem && rawItemsList.length > 0) return;

                        const itemType = l.type || '정기';

                        // 세부구분 1, 2, 3 정규화 (SORT와 100% 동일)
                        let rawDt1 = l.detailType || l.detail_type || (itemType === '정기' ? 'PM 점검' : 'BM 점검');
                        let rawDt2 = l.detailType2 || l.detail_type2 || '';
                        let rawDt3 = l.detailType3 || l.detail_type3 || '';
                        let dt1 = '', dt2 = '', dt3 = '';

                        if (rawDt1.includes(' > ')) {
                            const parts = rawDt1.split(' > ').map(p => p.trim());
                            dt1 = parts[0] || '';
                            dt2 = parts[1] || rawDt2 || '';
                            dt3 = parts[2] || rawDt3 || '';
                        } else if (rawDt2.includes(' > ')) {
                            const parts = rawDt2.split(' > ').map(p => p.trim());
                            dt1 = rawDt1.trim();
                            dt2 = parts[0] || '';
                            dt3 = parts[1] || rawDt3 || '';
                        } else {
                            dt1 = rawDt1.trim();
                            dt2 = rawDt2.trim();
                            dt3 = rawDt3.trim();
                        }

                        if (itemType === '비정기' && (!dt3 || dt3 === '미지정' || dt3 === '-')) {
                            const pureContent = l.content || l.code || '';
                            if (pureContent) {
                                const allowedIrregularItems = [
                                    "현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상",
                                    "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"
                                ];
                                const items = typeof window.splitSafetyContent === 'function' ? window.splitSafetyContent(pureContent) : pureContent.split(',').map(s => s.trim());
                                for (const item of items) {
                                    let pureItem = item.replace(/\[.*?\]\s*/g, '').trim();
                                    if (pureItem.includes(' - ')) {
                                        pureItem = pureItem.split(' - ')[0].trim();
                                    }
                                    if (pureItem && allowedIrregularItems.includes(pureItem)) {
                                        dt3 = pureItem;
                                        break;
                                    }
                                }
                            }
                        }

                        const finalDetailType = dt3 && dt3 !== '미지정' ? `${dt1} > ${dt2} > ${dt3}` : (dt2 && dt2 !== '미지정' ? `${dt1} > ${dt2}` : dt1);

                        // SORT의 groupedResultsMap과 100% 동일한 groupKey
                        const sortRowKey = (itemType === '비정기')
                            ? `${site}_${equip}_${itemDate}_완료_${itemType}_${finalDetailType}_${l.id}`
                            : `${site}_${equip}_${itemDate}_완료_${itemType}_${finalDetailType}`;

                        if (!sortMatchedGroupMap.has(sortRowKey)) {
                            sortMatchedGroupMap.set(sortRowKey, {
                                site: site,
                                siteGroup: groupName,
                                type: itemType
                            });
                        }
                    });
                }
            });

            groupMap.forEach(group => {
                groupStats[groupName].total++;
                if (group.isCompleted) {
                    groupStats[groupName].completed++;
                }
                groupStats[groupName].md += calcValidMd(group.worker, group.md);
            });
        }
    });

    // [수정] 작업 구분별 현황(typeCounts): SORT와 동일하게 추출 및 병합된 완료 작업 목록에서 사업장 필터에 맞게 집계
    sortMatchedGroupMap.forEach(row => {
        const isTypeCountValid = !integSelectedSite || integSelectedSite === row.siteGroup;
        if (isTypeCountValid) {
            if (typeCounts[row.type] !== undefined) {
                typeCounts[row.type]++;
            }
        }
    });

    const groups = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
    const groupColors = {
        'SEC': 'linear-gradient(to top, #034EA2, #4a8eff)',
        'SKH 이천': 'linear-gradient(to top, #eb371f, #ff7b72)', // [요청] 붉은 계열로 색상 변경
        'SKH 청주': 'linear-gradient(to top, #F37021, #ff9e66)',
        '기타사업장': 'linear-gradient(to top, #8957e5, #a371f7)',
        'SCS 서안': 'linear-gradient(to top, #0096D6, #66c2ff)',
        'SKH 우시': 'linear-gradient(to top, #d29922, #e3b341)',
        '기타 해외': 'linear-gradient(to top, #00a8a8, #33d1d1)',
        '개발': 'linear-gradient(to top, #db61a2, #f778ba)',
        '기타': 'linear-gradient(to top, #1b7c83, #3fb950)'
    };

    if (progressChartEl) {
        progressChartEl.innerHTML = '';
        progressChartEl.classList.add('integ-bar-chart-container');
        const yAxisMax = 100;

        const sortedProgressGroups = [...groups].sort((a, b) => {
            const statsA = groupStats[a];
            const statsB = groupStats[b];
            const rateA = statsA.total === 0 ? 0 : Math.round((statsA.completed / statsA.total) * 100);
            const rateB = statsB.total === 0 ? 0 : Math.round((statsB.completed / statsB.total) * 100);
            if (rateB !== rateA) return rateB - rateA;
            return a.localeCompare(b);
        });

        sortedProgressGroups.forEach(group => {
            const stats = groupStats[group];
            const rate = stats.total === 0 ? 0 : Math.round((stats.completed / stats.total) * 100);

            const barGroup = document.createElement('div');
            barGroup.className = 'bar-group integ-bar-group';

            const maxBarHeight = 160; // [수정] 막대 최대 높이 축소
            const barHeight = (rate / yAxisMax) * maxBarHeight;
            const bgStyle = groupColors[group];

            const tpl = typeof window.getTemplateContent === 'function' ? window.getTemplateContent('integ-basic-bar-template') : null;
            if (tpl) {
                barGroup.innerHTML = tpl.querySelector('.bar-group').innerHTML;
                barGroup.querySelector('.bar-value').innerHTML = `${rate}% <span>(${stats.completed}/${stats.total})</span>`;
                const bar = barGroup.querySelector('.bar');
                bar.style.height = `${barHeight}px`;
                bar.style.background = bgStyle;
                const barLabel = barGroup.querySelector('.bar-label');
                barLabel.textContent = group;
                barLabel.title = group;
                progressChartEl.appendChild(barGroup);
            }
        });
    }

    if (mdChartEl) {
        mdChartEl.innerHTML = '';
        mdChartEl.classList.add('integ-bar-chart-container');

        const yAxisMax = 100;

        const sortedMdGroups = [...groups].sort((a, b) => {
            const statsA = groupStats[a];
            const statsB = groupStats[b];
            const mdRateA = statsA.totalMd === 0 ? 0 : Math.round((statsA.md / statsA.totalMd) * 100);
            const mdRateB = statsB.totalMd === 0 ? 0 : Math.round((statsB.md / statsB.totalMd) * 100);
            if (mdRateB !== mdRateA) return mdRateB - mdRateA;
            return a.localeCompare(b);
        });

        sortedMdGroups.forEach(group => {
            const stats = groupStats[group];
            const mdVal = Number.isInteger(stats.md) ? stats.md : stats.md.toFixed(1);
            const mdRate = stats.totalMd === 0 ? 0 : Math.round((stats.md / stats.totalMd) * 100);

            const barGroup = document.createElement('div');
            barGroup.className = 'bar-group integ-bar-group';

            const maxBarHeight = 160; // [수정] 막대 최대 높이 축소
            const barHeight = Math.min((mdRate / yAxisMax) * maxBarHeight, maxBarHeight);
            const bgStyle = groupColors[group];

            const tpl = typeof window.getTemplateContent === 'function' ? window.getTemplateContent('integ-basic-bar-template') : null;
            if (tpl) {
                barGroup.innerHTML = tpl.querySelector('.bar-group').innerHTML;
                barGroup.querySelector('.bar-value').innerHTML = `${mdRate}% <span>(${mdVal}/${stats.totalMd})</span>`;
                const bar = barGroup.querySelector('.bar');
                bar.style.height = `${barHeight}px`;
                bar.style.background = bgStyle;
                bar.title = `실제 공수: ${mdVal} / 총 공수: ${stats.totalMd}`;
                const barLabel = barGroup.querySelector('.bar-label');
                barLabel.textContent = group;
                barLabel.title = group;
                mdChartEl.appendChild(barGroup);
            }
        });
    }

    const maintSummaryEl = document.getElementById('integ-maint-summary');
    if (maintSummaryEl) {
        maintSummaryEl.textContent = '';
    }

    // [추가] 작업 구분별 현황 차트 렌더링
    if (itemChartEl) {
        // 상위 카드 자체의 제목을 직접 변경하여 카드 중첩 현상 방지
        const outerCard = itemChartEl.closest('.status-group');
        if (outerCard) {
            const cardTitle = outerCard.querySelector('.status-group-title');
            if (cardTitle) cardTitle.textContent = '작업 구분별 현황';
            outerCard.classList.remove('integ-full-width-card'); // 가로 배치 시 강제 100% 클래스 제거
        }

        itemChartEl.style.display = 'flex';
        itemChartEl.style.flexDirection = 'column';
        itemChartEl.style.alignItems = 'center';
        itemChartEl.style.width = '100%';
        itemChartEl.className = 'integ-maint-category-wrapper'; // 내부 중첩 카드 스타일 제거
        itemChartEl.innerHTML = '';

        const filterGroup = document.createElement('div');
        filterGroup.style.display = 'flex';
        filterGroup.style.gap = '5px'; // [수정] 3개 가로 배치 시 공간 확보를 위해 버튼 간격 축소
        filterGroup.style.justifyContent = 'center';
        filterGroup.style.marginBottom = '0px'; // [수정] 필터 버튼과 막대그래프 사이 빈 공간(여백) 완전 제거
        filterGroup.style.flexWrap = 'wrap';

        const filterOptions = ['전체', 'SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
        filterOptions.forEach(opt => {
            const btn = document.createElement('button');
            btn.textContent = opt;
            const isActive = (!integSelectedSite && opt === '전체') || integSelectedSite === opt;
            btn.className = isActive ? 'btn-blue-sm' : 'btn-gray';
            btn.onclick = () => {
                integSelectedSite = opt === '전체' ? null : opt;
                renderIntegMaintStats(mainData);
            };
            filterGroup.appendChild(btn);
        });
        itemChartEl.appendChild(filterGroup);

        const chartContainer = document.createElement('div');
        chartContainer.id = 'integ-maint-category-chart';
        chartContainer.className = 'integ-bar-chart-container';
        itemChartEl.appendChild(chartContainer);

        const typeOrder = ['정기', '비정기', '고객대응', '용액제조', '온라인점검'];
        const typeColors = {
            '정기': 'linear-gradient(to top, #238636, #3fb950)',
            '비정기': 'linear-gradient(to top, #eb371f, #ff7b72)',
            '고객대응': 'linear-gradient(to top, #d29922, #f0883e)',
            '용액제조': 'linear-gradient(to top, #8957e5, #a371f7)',
            '온라인점검': 'linear-gradient(to top, #0078d4, #58a6ff)'
        };

        const maxY = Math.max(...Object.values(typeCounts), 10);
        let yAxisMax = 10;
        if (maxY > 10) yAxisMax = Math.ceil(maxY / 10) * 10;
        if (maxY > 50) yAxisMax = Math.ceil(maxY / 50) * 50;
        if (maxY > 100) yAxisMax = Math.ceil(maxY / 100) * 100;

        typeOrder.forEach(type => {
            const count = typeCounts[type] || 0;
            const barGroup = document.createElement('div');
            barGroup.className = 'bar-group integ-bar-group';

            const maxBarHeight = 160; // [수정] 막대 최대 높이 축소
            const barHeight = yAxisMax > 0 ? (count / yAxisMax) * maxBarHeight : 0;

            const tpl = typeof window.getTemplateContent === 'function' ? window.getTemplateContent('integ-basic-bar-template') : null;
            if (tpl) {
                barGroup.innerHTML = tpl.querySelector('.bar-group').innerHTML;
                barGroup.querySelector('.bar-value').innerHTML = `${count}`;
                const bar = barGroup.querySelector('.bar');
                bar.style.height = `${barHeight}px`;
                bar.style.background = typeColors[type];
                const barLabel = barGroup.querySelector('.bar-label');
                barLabel.textContent = type;
                barLabel.title = type;
                chartContainer.appendChild(barGroup);
            }
        });
    }
}

function toggleIntegPeriodMode() {
    const type = document.getElementById('integ-period-type').value;
    const elements = {
        'month': document.getElementById('integ-maint-month'),
        'year': document.getElementById('integ-maint-year'),
        'custom': [document.getElementById('integ-maint-start'), document.getElementById('integ-maint-end'), document.getElementById('integ-maint-tilde')]
    };

    Object.values(elements).flat().forEach(el => { if (el) el.style.display = 'none'; });

    if (type === 'month') elements['month'].style.display = 'inline-block';
    else if (type === 'year') elements['year'].style.display = 'inline-block';
    else if (type === 'custom') elements['custom'].forEach(el => el.style.display = 'inline-block');

    document.getElementById('integ-title-period').textContent = type === 'month' ? '월간' : (type === 'year' ? '연간' : '기간별');
    renderIntegMaintStats();
}

/* ==========================================================================
   6. 헬퍼 함수 (Helpers)
   ========================================================================== */
// 차트를 그려주는 공통 함수
function renderChartWithAxis(container, dataCounts, colorMapOrArray, onClickHandler, selectedKey) {
    container.innerHTML = '';
    const values = Object.values(dataCounts).map(v => (typeof v === 'object' ? v.total : v));
    const maxVal = values.length > 0 ? Math.max(...values) : 0;
    let yAxisMax = 10;
    if (maxVal > 10) yAxisMax = Math.ceil(maxVal / 5) * 5;

    Object.keys(dataCounts).forEach((key, index) => {
        let count = dataCounts[key];
        let setupCount = 0;

        if (typeof count === 'object') {
            setupCount = count.setup || 0;
            count = count.total || 0;
        }

        const maxBarHeight = 180;
        const barHeight = yAxisMax > 0 ? (count / yAxisMax) * maxBarHeight : 0;

        let bgStyle = 'var(--c-border)';
        if (Array.isArray(colorMapOrArray)) bgStyle = colorMapOrArray[index % colorMapOrArray.length];
        else if (colorMapOrArray[key]) bgStyle = colorMapOrArray[key];

        const isActive = selectedKey === key;
        const activeClass = isActive ? 'active' : '';

        const barGroup = document.createElement('div');
        barGroup.className = 'bar-group';
        if (selectedKey && selectedKey !== '전체' && !isActive) barGroup.classList.add('faded');

        let barContent = '';
        if (setupCount > 0) {
            // 셋업 중인 장비가 있으면 막대 안에 투명도(빗금) 패턴으로 표시해줍니다.
            const setupHeightPct = (setupCount / count) * 100;
            const setupOverlay = `<div style="width: 100%; height: ${setupHeightPct}%; background: repeating-linear-gradient(45deg, rgba(255,255,255,0.3), rgba(255,255,255,0.3) 5px, transparent 5px, transparent 10px); border-bottom: 1px solid rgba(255,255,255,0.5); position: absolute; top: 0; left: 0;" title="셋업중: ${setupCount}대"></div>`;

            barContent = `
                <div class="bar-value">
                    ${count}
                    <span style="font-size:11px; color:var(--c-yellow); margin-left:2px;">(${setupCount})</span>
                </div>
                <div class="bar ${activeClass}" style="height: ${barHeight}px; background: ${bgStyle}; position: relative; overflow: hidden;">
                    ${setupOverlay}
                </div>
            `;
        } else {
            barContent = `
                <div class="bar-value">${count}</div>
                <div class="bar ${activeClass}" style="height: ${barHeight}px; background: ${bgStyle};"></div>
            `;
        }

        barGroup.innerHTML = `
            ${barContent}
            <div class="bar-label" title="${key}">${key}</div>
        `;

        if (onClickHandler) {
            barGroup.onclick = () => onClickHandler(key);
            barGroup.style.cursor = 'pointer';
        }
        container.appendChild(barGroup);
    });
}

function renderGenericSetupList(listEl, list, isCompletedMode) {
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    list.forEach(item => {
        const parts = item.equip.split('::');
        const name = parts[0];
        const serial = parts.length > 1 ? parts[1] : '';

        const matchedModel = equipmentModels.find(m => m.name === name);
        const displayModel = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : name;
        const progressColor = item.progress === 100 ? '#238636' : '#1f6feb';

        const detailData = JSON.parse(localStorage.getItem(`details_${item.site}_${item.equip}`)) || {};
        const custEquipName = (detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : '';

        const li = document.createElement('li');
        li.className = 'status-list-item';

        let subInfo = '';
        if (custEquipName) subInfo = `[${escapeHtml(custEquipName)}]`;
        else if (serial) subInfo = `[${escapeHtml(serial)}]`;

        const mainInfo = `${escapeHtml(item.site)} > ${escapeHtml(displayModel)}`;
        const fullTitle = `${mainInfo} ${subInfo}`.replace(/<[^>]*>?/gm, '').trim();

        let rightCol = '';
        if (isCompletedMode) {
            let displayStatus = '셋업 완료';
            if (item.equipStatus === '이관 대기') displayStatus = '이관 대기';
            else if (['워런티', '가동 장비', '유휴 장비'].includes(item.equipStatus)) displayStatus = '이관 완료';

            let statusColor = '#1f6feb';
            if (displayStatus === '이관 대기') statusColor = '#d29922';
            else if (displayStatus === '이관 완료') statusColor = '#3fb950';

            rightCol = `
                <span style="width: 70px; text-align: center; font-size: 12px; color: ${statusColor}; font-weight: bold; flex-shrink: 0;">${displayStatus}</span>
                <span class="status-count integ-setup-complete-col-date">${item.date || ''}</span>
            `;
        } else {
            rightCol = `<span class="status-count integ-setup-detail-col-progress">${item.progress}%</span>`;
        }

        li.innerHTML = `
            <span class="status-color equip-bar" style="background-color: ${progressColor};"></span>
            <div style="flex: 1; display: flex; align-items: center; min-width: 0;">
                <span class="status-name ${isCompletedMode ? 'integ-setup-complete-col-name' : 'integ-setup-detail-col-name'}" title="${fullTitle}" style="margin-right: 0;">${mainInfo}${subInfo ? `<span class="equip-serial">${subInfo}</span>` : ''}</span>
            </div>
            ${rightCol}
        `;

        li.onclick = () => {
            if (typeof currentGanttFilters !== 'undefined') {
                currentGanttFilters.site = item.site;
                currentGanttFilters.equip = item.equip;
            }
            if (typeof showHomeSection === 'function') showHomeSection('setup');
            if (typeof updateSetupDashboard === 'function') updateSetupDashboard();
        };
        listEl.appendChild(li);
    });
}